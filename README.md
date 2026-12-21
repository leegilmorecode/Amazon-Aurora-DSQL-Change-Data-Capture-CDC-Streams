# Amazon Aurora DSQL Change Data Capture (CDC) Streams

In this article, we will cover how to publish business events with a transactional outbox on Amazon Aurora DSQL change data capture, using TypeScript, the AWS CDK and our fictitious online bike shop Gilmore Bikes — and how it compares to DynamoDB Streams.

![image](./docs/images/cover.png)

> This is a learning example, not production-ready. The API is publicly accessible and has no authentication; anyone with its URL can place orders. Deploy only in a dedicated development account, do not use sensitive data, and destroy the stacks when finished. AWS usage incurs charges.

You can find the associated article here: https://blog.serverlessadvocate.com/

### Architecture

```mermaid
flowchart LR
  customer["Customer<br/>(npm run send)"] -->|"POST /orders"| api["Amazon API Gateway<br/>REST API"]

  api --> create["Create order Lambda<br/>Drizzle ORM, role orders_app"]

  subgraph dsql["Amazon Aurora DSQL"]
    db[("orders · order_items<br/>outbox")]
    db -. "every committed row" .-> cdc["CDC stream<br/>UNORDERED · JSON"]
  end

  create -->|"one transaction:<br/>order + items + OrderCreated event"| db
  migrate["Migration custom resource<br/>Drizzle migrate, role admin"] -.->|"DDL · CREATE ROLE · AWS IAM GRANT"| db

  cdc -->|"PutRecords"| kds["Amazon Kinesis Data Streams<br/>on demand · 10 MiB records"]
  kds -->|"event filter:<br/>table = outbox, op = c"| publish["Publish events Lambda"]
  publish -. "failed batches" .-> failures["Amazon SQS<br/>publisher failures"]
  publish -->|"PutEvents"| bus["Amazon EventBridge<br/>orders bus"]
  bus -->|"rule: OrderCreated"| warehouse["Receive order Lambda<br/>dedupes on the event id"]
  warehouse -->|"conditional write"| ddb[("Amazon DynamoDB<br/>warehouse table")]
  bus -. "after retries" .-> dlq["Amazon SQS<br/>dead letter queue"]
```

1. A customer places an order through `POST /orders`. The create order function builds the order and its `OrderCreated` business event, and commits the order row, its items and the event (a row in the `outbox` table) in **one Aurora DSQL transaction**. Either both are committed, or neither is: there is no window where the order is saved but the event is lost. The function connects as the `orders_app` database role with an IAM authentication token, so there is no password anywhere.
2. On commit, the CDC stream writes a JSON record for every changed row — the order, each item and the outbox row — to the Kinesis data stream we own.
3. The Lambda event source mapping filters on the record's own JSON (`source.table` is `outbox` and `op` is `c`), so only new business events reach the publisher. The order and item rows are skipped by the iterator and cost no invocation at all.
4. The publisher maps each outbox row to an EventBridge entry: the `event_type` becomes the detail-type, and the payload — the event our own code wrote — becomes the detail, alongside the event id and the commit timestamp. Records it can't publish are reported as partial batch failures, and batches that keep failing go to the SQS failures queue.
5. A rule routes `OrderCreated` to the warehouse, which records the pick. CDC delivery is at least once, so it writes conditionally on the event id and an order is only ever picked once.

The outbox is the point. Business events are written in code as a versioned contract, rather than derived from table rows downstream, which also sidesteps the parts of CDC that are hardest to consume: no before-image is needed, and nothing has to be rebuilt from row changes.

### What gets deployed

- An **Aurora DSQL cluster** (`@aws-cdk/aws-dsql-alpha`) holding `orders`, `order_items` and `outbox`.
- A **migration custom resource** which, as `admin`, creates the `orders_app` database role, maps it to the create order function's IAM role with `AWS IAM GRANT`, applies the committed Drizzle migrations, and grants `orders_app` nothing but `SELECT` and `INSERT` on the three tables. It is also what wakes an idle cluster, which `CreateStream` needs.
- A **Kinesis data stream** (on demand, 10 MiB records) and an **Aurora DSQL CDC stream** delivering to it, with an IAM role that only Aurora DSQL can assume, scoped to this cluster.
- Four **Lambda functions** (create order, migration, publisher, warehouse), an **API Gateway REST API**, an **EventBridge bus** and rule, a **DynamoDB table**, and two **SQS failure queues**.

Two escape hatches are needed today, both in `bike-shop-service/app-constructs`:

- `aws-cdk-lib` 2.279.0 only generates `CfnCluster` in `aws-dsql` — there is no `CfnStream` for `AWS::DSQL::Stream`, and the alpha L2 has nothing for streams — so the CDC stream is a raw `CfnResource` (`app-constructs/cdc-stream`), with the schema validation acknowledged for that one resource.
- The Kinesis L2 has no record size property, so `MaxRecordSizeInKiB` is set on its L1 (`app-constructs/kinesis-stream`). At the Kinesis default of 1 MiB the CDC stream would turn `IMPAIRED` with `KINESIS_OVERSIZE_RECORD`.

### Deploying the solution

Prerequisites: Node.js 24, npm, AWS credentials, and a CDK-bootstrapped account in a region where Aurora DSQL and its CDC streams are available.

1. In the `bike-shop-service` folder run `npm i`.
2. In `bike-shop-service/app-config/app-config.ts` replace the placeholder account ids (i.e. `111111111111` for `develop`) with your own AWS account ids. Ephemeral environments (i.e. `pr-123`) deploy to the `develop` account.
3. Make sure your AWS credentials are for the `develop` account (i.e. `export AWS_PROFILE=<your-develop-profile>`), and that the account is bootstrapped in `eu-west-1` (`npx cdk bootstrap aws://<account-id>/eu-west-1`).
4. In the `bike-shop-service` folder run `npm run deploy:develop`. The migration custom resource runs the DDL, and the CDC stream is created after it (stream creation typically takes one to three minutes).
5. In the `bike-shop-service` folder run `npm run send` to place the sample orders.

To remove the solution run `npm run remove:develop` in the `bike-shop-service` folder. The `develop` cluster and table are destroyed with their data; `staging` and `prod` are retained and the cluster has deletion protection.

### Placing orders

```
npm run send
```

```
✔ 201 an enduro bike and two bottles (white glove, £2,529.00)
    order 8f14e45f-ceea-467a-8a36-dedd4bea2543 · event c9f0f895-fb98-4b91-99f5-1fd0297e236d
✔ 201 a set of wheels shipped to ireland (international courier)
✔ 201 a chain and some tyre levers (standard, £26.98)
✖ 400 an order with no items (rejected before it reaches the database)
```

The script reads the api url from the `cdk-outputs.json` file the deploy writes. Give it a few seconds, then look at the warehouse table for the picks, the publisher's logs for the replication lag (`ts_ms` minus `source.ts_ms`), and `BehindSourceLag` and `IsImpaired` in the `AWS/AuroraDSQL` namespace.

### Changing the database schema

The migrations in `bike-shop-service/drizzle` are generated from `stateless/src/db/schema.ts` and committed. After changing the schema run:

```
npm run db:generate
```

This runs `drizzle-kit generate` and then rewrites each statement for Aurora DSQL with `dsql-lint` (turning `CREATE INDEX` into `CREATE INDEX ASYNC`, for example). Review and commit the result, then deploy: the migration applies one DDL statement per transaction, as Aurora DSQL requires, and records each one, so a run that dies partway resumes where it left off.

### Running the tests

In the `bike-shop-service` folder run `npm test`, `npm run typecheck` and `npm run synth:develop`. The tests cover the order domain, all three handlers (including the CDC record format, at-least-once delivery and partial batch failures), the EventBridge adapter, and the synthesised CloudFormation for both stacks. They mock AWS calls, so they don't prove deployment, cluster connectivity or CDC delivery.

### Things worth knowing

- **At least once, and unordered.** The same outbox row can be delivered twice, and `UNORDERED` is the only mode, so two events about the same order can arrive out of commit order. Every event carries its outbox id (consumers dedupe on it) and the commit timestamp in nanoseconds (`source.ts_ns`), which is the total order of transactions.
- **Every table streams.** There is no table filter on the CDC stream itself, so the order and item rows are delivered to Kinesis and billed, even though the event filter means they never invoke a function.
- **The outbox only grows.** Keep the rows as an event log, or delete old ones on a schedule — but never insert and delete a row in the same transaction, as CDC publishes only each row's net effect per transaction, so that event would never be streamed at all.
- **Replacement and the five-stream quota.** Changing any property of the CDC stream except its tags replaces it, and CloudFormation creates the new stream before deleting the old one. A `FAILED` stream can't recover; it has to be deleted and recreated.
- **The retry callback must have no side effects.** `transactionWithRetry` re-runs the whole callback when the transaction conflicts at commit, which is precisely why the event is written as a row rather than published from inside the transaction.
- **`@aws/aurora-dsql-drizzle` is pre-1.0** (0.2.0 here), so it is pinned exactly.

See the AWS documentation for [CDC streams](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/cdc-streams.html), the [record format](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/cdc-record-format.html), [configuring IAM](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/cdc-iam.html), [monitoring streams](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/cdc-monitoring.html) and the [Aurora DSQL adapter for Drizzle ORM](https://github.com/awslabs/aurora-dsql-orms/blob/main/node/drizzle/README.md).
