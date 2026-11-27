// Banco local: dos peers Chromium, un NAT simulado y un observador STUN propio.
// Ejecutar: node apps/desktop/diagnostics/direct-udp/verify.mjs --stun-local
// La redirección de datagramas representa la traducción del router en este banco.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { generateIdentity } from '@luxy/remote-crypto';

const cookie = 0x2112a442;
function binding(packet, type) {
  return (
    packet.length >= 20 &&
    packet.length < 2048 &&
    packet.length % 4 === 0 &&
    packet.readUInt16BE(0) === type &&
    packet.readUInt16BE(2) === packet.length - 20 &&
    packet.readUInt32BE(4) === cookie
  );
}

// RFC 8489 §14.2: el puerto y la dirección son los del datagrama recibido.
// El identificador de transacción copiado pertenece al cliente ICE de Chromium.
function observedBinding(request, source) {
  const reply = Buffer.alloc(32);
  request.copy(reply, 0, 0, 20);
  reply.writeUInt16BE(0x0101, 0);
  reply.writeUInt16BE(12, 2);
  reply.writeUInt16BE(0x0020, 20);
  reply.writeUInt16BE(8, 22);
  reply[25] = 1;
  reply.writeUInt16BE(source.port ^ (cookie >>> 16), 26);
  const address = Buffer.from(source.address.split('.').map(Number));
  reply.writeUInt32BE((address.readUInt32BE(0) ^ cookie) >>> 0, 28);
  return reply;
}

function localInterfaces() {
  const entries = Object.entries(networkInterfaces()).flatMap(([name, nics]) =>
    (nics ?? [])
      .filter(
        (n) =>
          n.family === 'IPv4' &&
          !n.internal &&
          /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address),
      )
      .map((n) => ({
        address: n.address,
        physical: /wi-fi|ethernet/i.test(name) && !/virtual|vethernet|vpn/i.test(name),
      })),
  );
  return entries.sort((a, b) => Number(b.physical) - Number(a.physical)).map((e) => e.address);
}

export async function runDiscovery({ report, makePeer, authenticated, waitFor, stage }) {
  const local = localInterfaces();
  assert.ok(local.length);
  const address = local[0];
  const sockets = new Set();
  const bind = async () => {
    const socket = createSocket('udp4');
    await new Promise((resolve, reject) => {
      socket.once('error', reject);
      socket.bind(0, address, resolve);
    });
    socket.on('error', () => {
      report.udpError = true;
    });
    sockets.add(socket);
    return socket;
  };
  const release = async (socket) => {
    await new Promise((resolve) => socket.close(resolve));
    sockets.delete(socket);
  };
  // Todas las respuestas se envían sólo a extremos locales esperados del propio ensayo.
  const send = (socket, packet, target) => {
    assert.ok(local.includes(target.address));
    socket.send(packet, target.port, target.address);
  };
  report.scenario = 'native-stun-different-port';
  try {
    stage('bindLocal');
    const observer = await bind();
    const ingress = await bind();
    const mapped = await bind();
    const insidePeer = await bind();
    const incorrect = await bind();
    const hostReservation = await bind();
    const viewerReservation = await bind();
    const observerEndpoint = observer.address();
    const mappedEndpoint = mapped.address();
    const hostPort = hostReservation.address().port;
    const viewerPort = viewerReservation.address().port;
    assert.notEqual(mappedEndpoint.port, hostPort);
    await release(hostReservation);
    await release(viewerReservation);

    let host, viewer;
    const requests = new Set();
    let observedPort;
    let checksFromViewer = 0;
    let repliesFromHost = 0;
    let wrongPortChecks = 0;
    incorrect.on('message', (packet, from) => {
      if (local.includes(from.address) && from.port === viewerPort && binding(packet, 1))
        wrongPortChecks++;
    });
    ingress.on('message', (packet, from) => {
      if (!local.includes(from.address) || from.port !== hostPort || !binding(packet, 1)) return;
      if (host && from.address !== host.address) return;
      host = from;
      requests.add(packet.subarray(8, 20).toString('hex'));
      send(mapped, packet, observerEndpoint);
    });
    observer.on('message', (packet, from) => {
      if (
        from.address !== mappedEndpoint.address ||
        from.port !== mappedEndpoint.port ||
        !binding(packet, 1)
      )
        return;
      observedPort = from.port;
      send(observer, observedBinding(packet, from), from);
    });
    mapped.on('message', (packet, from) => {
      if (!host) return;
      if (from.address === observerEndpoint.address && from.port === observerEndpoint.port) {
        if (binding(packet, 0x0101) && requests.delete(packet.subarray(8, 20).toString('hex'))) {
          report.stunTransactionMatched = true;
          send(ingress, packet, host);
        }
        return;
      }
      if (!local.includes(from.address) || from.port !== viewerPort) return;
      if (viewer && from.address !== viewer.address) return;
      viewer = from;
      checksFromViewer++;
      send(insidePeer, packet, host);
    });
    insidePeer.on('message', (packet, from) => {
      if (!viewer || from.address !== host.address || from.port !== host.port) return;
      repliesFromHost++;
      send(mapped, packet, viewer);
    });

    stage('offerAndAnswer');
    const hostPeer = await makePeer('host', hostPort, [
      { urls: 'stun:' + address + ':' + ingress.address().port },
    ]);
    const viewerPeer = await makePeer('visor', viewerPort);
    const sid = randomUUID();
    const offer = authenticated(await hostPeer('offer'), generateIdentity(), 'offer', sid);
    const answer = authenticated(
      await viewerPeer('answer', offer),
      generateIdentity(),
      'answer',
      sid,
    );
    await hostPeer('apply', answer);

    stage('nativeDiscovery');
    const reflected = await waitFor(
      async () =>
        (await hostPeer('candidates', true)).find(
          (c) =>
            c.type === 'srflx' &&
            c.protocol === 'udp' &&
            c.address === mappedEndpoint.address &&
            c.port === observedPort,
        ),
      9000,
    );
    report.chromiumDiscoveredDifferentPort = reflected.port !== host.port;
    assert.ok(report.chromiumDiscoveredDifferentPort && report.stunTransactionMatched);
    stage('signalingAlone');
    await delay(1900);
    const before = await viewerPeer('snapshot');
    report.signalingOnly =
      !before.connected &&
      !before.selected &&
      !before.message &&
      !before.pixels &&
      checksFromViewer === 0 &&
      repliesFromHost === 0;
    assert.ok(report.signalingOnly);

    stage('incorrectPort');
    // Usar literalmente el puerto interno aquí atajaría el NAT: ambos peers viven
    // en el mismo Windows. Este puerto local está reservado y descarta cada prueba.
    const wrong = reflected.candidate.split(' ');
    assert.equal(Number(wrong[5]), observedPort);
    wrong[5] = String(incorrect.address().port);
    await viewerPeer('add', {
      candidate: wrong.join(' '),
      sdpMid: reflected.sdpMid,
      sdpMLineIndex: reflected.sdpMLineIndex,
    });
    await waitFor(() => wrongPortChecks >= 2, 7500);
    const incorrectState = await viewerPeer('snapshot');
    report.wrongPortChecked = wrongPortChecks >= 2;
    report.wrongPortNoRoute =
      !incorrectState.connected &&
      !incorrectState.selected &&
      !incorrectState.message &&
      !incorrectState.pixels &&
      checksFromViewer === 0 &&
      repliesFromHost === 0;
    assert.ok(report.wrongPortNoRoute);

    stage('nativeCandidateSignaled');
    await viewerPeer('add', {
      candidate: reflected.candidate,
      sdpMid: reflected.sdpMid,
      sdpMLineIndex: reflected.sdpMLineIndex,
    });
    const after = await waitFor(async () => {
      const state = await viewerPeer('snapshot');
      return state.connected && state.selected && state.message && state.pixels && state;
    }, 12500);
    const source = await hostPeer('snapshot');
    report.selectedAddressMatches = after.selected.remoteAddress === reflected.address;
    report.selectedPortMatches = after.selected.remotePort === observedPort;
    report.selectedRemoteType = after.selected.remoteType;
    report.selectedProtocol = after.selected.protocol;
    report.hostSelectedInternalPort = source.selected?.localPort === hostPort;
    report.hostSelectedObservedPort = source.selected?.localPort === observedPort;
    report.selectedObservedEndpoint =
      report.selectedAddressMatches &&
      report.selectedPortMatches &&
      report.selectedRemoteType === 'srflx' &&
      report.selectedProtocol === 'udp';
    report.hostLearnedCandidate = source.selected?.remoteType;
    report.twoWayMappedTraffic = checksFromViewer > 0 && repliesFromHost > 0;
    report.message = after.message;
    report.frame = { width: after.width, height: after.height, pixels: after.pixels };
    stage('cut');
    report.remoteCutObserved =
      (await hostPeer('cut')) && (await waitFor(() => viewerPeer('channelClosed'), 8000));
    report.cut = report.remoteCutObserved && (await viewerPeer('cut'));
    report.ok =
      report.selectedObservedEndpoint &&
      report.twoWayMappedTraffic &&
      report.hostLearnedCandidate === 'prflx' &&
      (report.hostSelectedInternalPort || report.hostSelectedObservedPort) &&
      report.cut &&
      !report.udpError &&
      !report.webRequests &&
      !report.permissionRequests;
  } finally {
    await Promise.all([...sockets].map(release));
  }
}
