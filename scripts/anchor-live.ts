import { currentAnchor } from '../lib/price/service';
import { anchorJson } from '../lib/price/json';
const v = anchorJson(await currentAnchor());
console.log(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x), 1));
