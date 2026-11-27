// Sólo loopback. Dos IPv4 distintas representan los exteriores de los NAT.
// El gateway se modela entregando la IP exterior y el puerto local anunciado.
// El banco no observa el puerto exterior para construir ningún candidato.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { generateIdentity } from '@luxy/remote-crypto';

function iceCheck(packet) {
  return (
    packet.length >= 20 && packet.readUInt16BE(0) === 1 && packet.readUInt32BE(4) === 0x2112a442
  );
}

export async function runBilateral({ report, makePeer, authenticated, waitFor, stage }) {
  report.scenario = 'two-local-endpoint-filtering-nats';
  const inside = '127.0.0.1';
  const sockets = [];
  const bind = async (address) => {
    const socket = createSocket('udp4');
    await new Promise((resolve, reject) => {
      socket.once('error', reject);
      socket.bind(0, address, resolve);
    });
    socket.on('error', () => {
      report.udpError = true;
    });
    sockets.push(socket);
    return socket;
  };

  async function testMode(preserve) {
    const key = preserve ? 'preserving' : 'translating';
    const result = (report[key] = {});
    stage(key + ':reserveOutsidePorts');
    const side = async (address) => {
      const guess = await bind(address);
      const mapped = preserve ? guess : await bind(address);
      return {
        address,
        guess,
        mapped,
        port: guess.address().port,
        opened: false,
        checks: 0,
        wrong: 0,
        closed: 0,
        accepted: 0,
        dtlsOrRtpHeader: 0,
      };
    };
    const a = await side('127.0.0.2');
    const b = await side('127.0.0.3');
    assert.notEqual(a.port, b.port);
    function wire(self, other) {
      // La dirección de origen distingue inequívocamente ambos lados del NAT.
      // Los envíos sólo pueden tener uno de estos dos destinos IPv4 locales.
      self.guess.on('message', (packet, src) => {
        if (src.address === inside && src.port === other.port) {
          if (iceCheck(packet)) {
            other.opened = true;
            other.checks++;
          }
          if (other.opened) other.mapped.send(packet, self.port, self.address);
          return;
        }
        if (src.address !== other.address || src.port !== other.mapped.address().port) return;
        if (self.mapped !== self.guess) {
          self.wrong++;
        } else if (!self.opened) {
          self.closed++;
        } else {
          self.accepted++;
          if ((packet[0] >= 20 && packet[0] < 64) || (packet[0] >= 128 && packet[0] < 192))
            self.dtlsOrRtpHeader++;
          // La IP y puerto del otro extremo se conservan también al recibir.
          other.mapped.send(packet, self.port, inside);
        }
      });
    }
    wire(a, b);
    wire(b, a);
    const host = await makePeer(key + '-host', a.port);
    const viewer = await makePeer(key + '-visor', b.port);
    const sid = randomUUID();
    const offer = authenticated(await host('offer'), generateIdentity(), 'offer', sid);
    const answer = authenticated(await viewer('answer', offer), generateIdentity(), 'answer', sid);
    await host('apply', answer);
    stage(key + ':localCandidates');
    const realCandidate = async (peer, side) =>
      await waitFor(
        async () =>
          (await peer('candidates', true)).find(
            (c) =>
              c.protocol === 'udp' &&
              c.type === 'host' &&
              c.port === side.port &&
              c.address === inside,
          ),
        5500,
      );
    function guessCandidate(c, exterior) {
      return {
        candidate:
          'candidate:test 1 udp 1686052607 ' +
          exterior +
          ' ' +
          c.port +
          ' typ srflx raddr 0.0.0.0 rport 0',
        sdpMid: c.sdpMid,
        sdpMLineIndex: c.sdpMLineIndex,
      };
    }
    const ac = await realCandidate(host, a);
    const bc = await realCandidate(viewer, b);
    stage(key + ':firstOutbound');
    await viewer('add', guessCandidate(ac, a.address));
    await waitFor(() => a.wrong + a.closed > 0, 4500);
    assert.equal(b.checks > 0 && !a.opened && a.accepted === 0, true);
    result.firstInboundDropped = true;
    stage(key + ':bilateralChecks');
    await host('add', guessCandidate(bc, b.address));
    await waitFor(() => a.checks >= 1 && b.checks >= 1, 6500);
    result.bothInitiated = true;
    if (!preserve) {
      await waitFor(() => a.wrong >= 2 && b.wrong >= 2, 6500);
      const [h, v] = await Promise.all([host('snapshot'), viewer('snapshot')]);
      result.wrongPortsReached = true;
      result.noRoute =
        !h.selected &&
        !v.selected &&
        !v.message &&
        !v.pixels &&
        !h.connected &&
        !v.connected &&
        a.accepted === 0 &&
        b.accepted === 0;
      assert.ok(result.noRoute);
    } else {
      stage(key + ':videoAndData');
      const route = (state, self, other) => ({
        connected: state.connected,
        udp: state.selected?.protocol === 'udp',
        localPortMatches: state.selected?.localPort === self.port,
        remoteAddressMatches: state.selected?.remoteAddress === other.address,
        remotePortMatches: state.selected?.remotePort === other.mapped.address().port,
      });
      // Cada transporte publica sus propias estadísticas. Esperamos a que los dos
      // seleccionen las tuplas comprobadas, incluso si el visor ya mostró imagen.
      await waitFor(async () => {
        const [h, v] = await Promise.all([host('snapshot'), viewer('snapshot')]);
        result.hostRoute = route(h, a, b);
        result.viewerRoute = route(v, b, a);
        result.selectedBothMappedEndpoints =
          Object.values(result.hostRoute).every(Boolean) &&
          Object.values(result.viewerRoute).every(Boolean);
        result.dtlsOrRtpHeadersBothWays = a.dtlsOrRtpHeader > 0 && b.dtlsOrRtpHeader > 0;
        result.message = v.message;
        result.frame = { width: v.width, height: v.height, pixels: v.pixels };
        return (
          result.selectedBothMappedEndpoints &&
          result.dtlsOrRtpHeadersBothWays &&
          result.message &&
          result.frame.pixels
        );
      }, 9500);
    }
    await host('cut');
    await viewer('cut');
  }
  try {
    await testMode(false);
    await testMode(true);
    report.ok = !report.udpError && !report.webRequests && !report.permissionRequests;
  } finally {
    await Promise.all(sockets.map((s) => new Promise((resolve) => s.close(resolve))));
  }
}
