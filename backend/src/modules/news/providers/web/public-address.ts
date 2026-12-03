import { BlockList, isIP } from 'node:net';

const REFUSED = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, incl. cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // protocol assignments
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarks
  ['224.0.0.0', 3], // multicast and reserved
] as const) REFUSED.addSubnet(net, prefix, 'ipv4'); // prettier-ignore

/** Global unicast is 2000::/3: loopback, unique-local (fc00::/7), link-local (fe80::/10), multicast and IPv4-mapped addresses are outside it. */
const GLOBAL_IPV6 = new BlockList();
GLOBAL_IPV6.addSubnet('2000::', 3, 'ipv6');
/** Inside it, but these embed an IPv4 address (NAT tunnels) or are documentation only. */
const TUNNEL_IPV6 = new BlockList();
for (const [net, prefix] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]] as const) TUNNEL_IPV6.addSubnet(net, prefix, 'ipv6');

/** True for an address of the public internet; our server never asks any other one for an article (decision 7d §13.1). */
export function isPublicAddress(address: string): boolean {
  const ip = address.split('%')[0]; // a zone id ("fe80::1%eth0")
  if (isIP(ip) === 4) return !REFUSED.check(ip, 'ipv4');
  return isIP(ip) === 6 && GLOBAL_IPV6.check(ip, 'ipv6') && !TUNNEL_IPV6.check(ip, 'ipv6');
}
