import assert from "node:assert";
import { networkOf } from "../worker/src/network.js";
const same = (a, b) => assert.equal(networkOf(a), networkOf(b), `${a} and ${b}`);
const differ = (a, b) => assert.notEqual(networkOf(a), networkOf(b), `${a} and ${b}`);
same("2a02:2f01:1234:5600:aaaa:bbbb:cccc:dddd", "2a02:2f01:1234:5600:1:2:3:4"); // two phones, one Wi-Fi
same("2a02:2f01:1234:5600::1", "2A02:2F01:1234:5600:9:8:7:6");
same("2a02:0db8:0001:0000::1", "2a02:db8:1::5");
same("::ffff:81.2.3.4", "81.2.3.4");
differ("2a02:2f01:1234:5600::1", "2a02:2f01:1234:5601::1");
differ("81.2.3.4", "81.2.3.5");
assert.equal(networkOf("2a02:db8::1"), "2a02:db8:0:0::/64");
assert.equal(networkOf("local"), "local");
console.log("network: ok");
