import { describe, expect, it } from 'vitest';
import { DIRECT_UDP_PORT } from './direct-candidate.js';
import { DirectCandidateHints, isPublicDirectIPv4, mappedDirectCandidate } from '../../shared/direct-candidate.js';

const local = 'candidate:123 1 udp 2122260223 192.168.1.44 49352 typ host generation 0 ufrag a+3/ network-cost 10';
const ordinary = '82.12.34.56';

describe('posibles destinos IPv4 a partir de los puertos locales de ICE', () => {
  it.each([
    '0.0.0.0', '0.1.1.1', '10.0.0.1', '100.64.0.0', '100.127.255.255', '127.1.2.3', '169.254.1.2',
    '172.16.0.0', '172.31.255.255', '192.168.0.1', '192.0.0.2', '192.0.2.1', '192.88.99.5',
    '198.18.0.1', '198.19.255.255', '198.51.100.1', '203.0.113.1', '224.0.0.1', '240.1.1.1',
    '255.255.255.255', '82.12.34.056', '8.1', '1.2.3.266', '::1', '::ffff:127.1.2.3', 'host.local',
    '82.12.34.56:49352', 'https://82.12.34.56', '82.12.34.56\n', '',
  ])('rechaza la dirección especial o mal formada %s', address => {
    expect(isPublicDirectIPv4(address)).toBe(false);
    expect(mappedDirectCandidate(local, address)).toBeNull();
  });

  it.each([ordinary, '100.63.255.255', '100.128.0.0', '172.15.255.255', '172.32.0.0'])(
    'admite IPv4 pública %s', address => expect(isPublicDirectIPv4(address)).toBe(true),
  );

  it.each(['192.168.1.44', '10.3.4.5', '172.21.0.4', '100.127.2.3', '043de6d1-93bd-40d6-b821-c200c4b7938a.local'])(
    'deriva de una interfaz local %s sin revelar su base ni sus extensiones', base => {
      const result = mappedDirectCandidate(local.replace('192.168.1.44', base).replace('udp', 'UDP'), ordinary);
      expect(result).toBe(`candidate:luxy4${DIRECT_UDP_PORT} 1 udp 1686052607 ${ordinary} ${DIRECT_UDP_PORT} typ srflx raddr 0.0.0.0 rport 9 ufrag a+3/`);
    },
  );

  it.each([
    ['123 1', '123 2'], ['udp', 'tcp'], ['49352', '0'], ['49352', '065'], ['49352', '65536'], ['typ host', 'typ srflx'],
    ['typ host', 'typ relay'], ['192.168.1.44', '2001:db8::2'], ['192.168.1.44', '127.0.0.1'],
    ['192.168.1.44', '8.1.2.3'], ['192.168.1.44', 'otra.example'], ['192.168.1.44', '239.1.2.3'],
    ['network-cost 10', 'ufrag other'], ['a+3/', 'a+3/\r\na=sensitive'], ['2122260223', '212226022300'],
    ['typ host', 'typ prflx'], ['generation 0', 'generation'], ['candidate:123', 'candidate:<>'],
  ])('no convierte una candidata que sustituye %s por %s', (before, after) => {
    expect(mappedDirectCandidate(local.replace(before, after), ordinary)).toBeNull();
  });

  it('conserva dos puertos para la misma IP, deduplica y acota toda la negociación', () => {
    const emitted: string[] = [];
    const hints = new DirectCandidateHints(candidate => emitted.push(candidate));
    hints.add(local, 'video', 0);
    hints.add(local, 'video', 0);
    hints.setAddress(ordinary);
    hints.add(local, 'video', 0);
    for (let port = 51000; port < 51020; port++) hints.add(local.replace('49352', String(port)), 'video', 0);
    expect(emitted.map(c => c.split(' ')[5])).toEqual(['49352', '51000', '51001', '51002', '51003', '51004', '51005', '51006']);
  });
});
