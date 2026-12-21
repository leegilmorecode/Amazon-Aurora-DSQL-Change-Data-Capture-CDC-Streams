import { existsSync, readFileSync } from 'node:fs';

type Outputs = Record<string, Record<string, string>>;

/**
 * Reads the api url from the cdk-outputs.json file that the deploy creates.
 */
export function getApiUrl(): string {
  if (!existsSync('cdk-outputs.json')) {
    throw new Error('deploy first to create cdk-outputs.json');
  }

  const outputs: Outputs = JSON.parse(readFileSync('cdk-outputs.json', 'utf8'));
  const stack = Object.values(outputs).find((output) => output.ApiUrl);

  if (!stack) throw new Error('no ApiUrl found in cdk-outputs.json');

  return stack.ApiUrl.replace(/\/$/, '');
}
