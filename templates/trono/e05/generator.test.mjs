import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as api from './generator.mjs';
import {runChecks} from './test-suite.mjs';
const catalog=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url),'utf8'));
test('E05 synthetic invariants',()=>{const result=runChecks(api,catalog);console.log(result);});
