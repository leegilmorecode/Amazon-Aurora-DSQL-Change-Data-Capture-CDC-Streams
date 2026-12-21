// check aurora dsql, its cdc streams and kinesis are all available in the region you pick
export enum Region {
  dublin = 'eu-west-1',
  london = 'eu-west-2',
  virginia = 'us-east-1',
  ohio = 'us-east-2',
  oregon = 'us-west-2',
}

export enum Stage {
  develop = 'develop',
  staging = 'staging',
  prod = 'prod',
  test = 'test',
}
