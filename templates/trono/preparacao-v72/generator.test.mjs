import {readFileSync} from "node:fs";
import * as lib from "./generator.mjs";
import {tests} from "./test-suite.mjs";
import * as motor from "../../../engine/queue.mjs";
const c=JSON.parse(readFileSync(new URL("./catalog.json",import.meta.url),"utf8"));
console.log(tests(c,lib,motor)+" verificações sintéticas aprovadas");
