CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"sku" varchar(64) NOT NULL,
	"name" varchar(256) NOT NULL,
	"category" varchar(32) NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_pence" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" varchar(64) NOT NULL,
	"currency" varchar(3) NOT NULL,
	"total_pence" integer NOT NULL,
	"shipping_country" varchar(2) NOT NULL,
	"status" varchar(32) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" varchar(64) NOT NULL,
	"event_version" varchar(8) NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX ASYNC "order_items_order_id_idx" ON "order_items"("order_id");
--> statement-breakpoint
CREATE INDEX ASYNC "outbox_aggregate_id_idx" ON "outbox"("aggregate_id");
