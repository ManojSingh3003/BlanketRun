import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('infra/template.yaml stays strictly within $0 AWS Always Free guardrails', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'infra', 'template.yaml'), 'utf8');

  assert.match(tpl, /BillingMode:\s*PROVISIONED/);
  assert.doesNotMatch(tpl, /PAY_PER_REQUEST/);
  assert.match(tpl, /ReadCapacityUnits:[\s\S]*?Default:\s*5[\s\S]*?MaxValue:\s*25/);
  assert.match(tpl, /WriteCapacityUnits:[\s\S]*?Default:\s*5[\s\S]*?MaxValue:\s*25/);
  assert.match(tpl, /AttributeName:\s*expiresAt/);
  assert.match(tpl, /StreamViewType:\s*NEW_AND_OLD_IMAGES/);

  assert.match(tpl, /Runtime:\s*nodejs22\.x/);
  assert.doesNotMatch(tpl, /VpcConfig:|AWS::EC2::NatGateway|AWS::ApiGateway/);
  assert.match(tpl, /AuthType:\s*NONE/);
  assert.doesNotMatch(tpl, /FunctionUrlConfig:[\s\S]*?Cors:/);

  assert.match(tpl, /BLANKETRUN_TABLE:\s*!Ref BlanketRunTable/);
  assert.match(tpl, /RetentionInDays:\s*7/);
  assert.match(tpl, /PointInTimeRecoveryEnabled:\s*false/);
});

test('amplify.yml builds @blanketrun/shared before @blanketrun/web and outputs apps/web/dist', () => {
  const amplify = fs.readFileSync(path.join(ROOT, 'amplify.yml'), 'utf8');

  assert.match(amplify, /npm ci/);
  assert.match(amplify, /--workspace=@blanketrun\/shared\s+run\s+build/);
  assert.match(amplify, /--workspace=@blanketrun\/web\s+run\s+build/);
  assert.match(amplify, /baseDirectory:\s*apps\/web\/dist/);
});
