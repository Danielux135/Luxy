/* global RTCPeerConnection, RTCIceCandidate, MediaStream, document, window, setInterval, clearInterval */
'use strict';

const peer = new RTCPeerConnection({
  iceServers: window.fixtureIceServers ?? [],
  iceTransportPolicy: 'all',
  bundlePolicy: 'max-bundle',
});
const gathered = [];
const observed = { message: false, pixels: false, width: 0, height: 0 };
let channel;
let drawing;
let track;

peer.onicecandidate = ({ candidate }) => {
  if (candidate) gathered.push(candidate.toJSON());
};
peer.ondatachannel = ({ channel: next }) => {
  channel = next;
  channel.onmessage = ({ data }) => {
    observed.message = data === 'colores-de-prueba';
  };
};
peer.ontrack = ({ track: incoming }) => {
  if (incoming.kind !== 'video') return;
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = new MediaStream([incoming]);
  document.body.appendChild(video);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  function checkPixels() {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);
    const left = ctx.getImageData(6, 6, 1, 1).data;
    const right = ctx.getImageData(canvas.width - 6, 6, 1, 1).data;
    if (left[0] > 200 && left[1] < 40 && right[1] > 200 && right[0] < 40) {
      Object.assign(observed, { pixels: true, width: canvas.width, height: canvas.height });
    } else {
      video.requestVideoFrameCallback(checkPixels);
    }
  }
  video.requestVideoFrameCallback(checkPixels);
  void video.play().catch(() => {});
};

window.fixture = {
  async offer() {
    channel = peer.createDataChannel('fixture');
    channel.onopen = () => channel.send('colores-de-prueba');
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    const draw = () => {
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 80, 96);
      ctx.fillStyle = '#00ff00';
      ctx.fillRect(80, 0, 80, 96);
    };
    const stream = canvas.captureStream(10);
    track = stream.getVideoTracks()[0];
    peer.addTrack(track, stream);
    draw();
    drawing = setInterval(draw, 160);
    await peer.setLocalDescription(await peer.createOffer());
    return peer.localDescription.sdp;
  },
  async answer(sdp) {
    await peer.setRemoteDescription({ type: 'offer', sdp });
    await peer.setLocalDescription(await peer.createAnswer());
    return peer.localDescription.sdp;
  },
  apply(sdp) {
    return peer.setRemoteDescription({ type: 'answer', sdp });
  },
  add(candidate) {
    return peer.addIceCandidate(candidate);
  },
  candidates(allowPartial = false) {
    if (!allowPartial && peer.iceGatheringState !== 'complete') return null;
    return gathered.map((init) => {
      const { protocol, address, port, type, sdpMid, sdpMLineIndex } = new RTCIceCandidate(init);
      return { protocol, address, port, type, sdpMid, sdpMLineIndex, candidate: init.candidate };
    });
  },
  async snapshot() {
    const stats = await peer.getStats();
    let selected;
    const transport = [...stats.values()].find((entry) => entry.type === 'transport');
    const row = stats.get(transport?.selectedCandidatePairId);
    if (row?.type === 'candidate-pair' && row.state === 'succeeded') {
      const local = stats.get(row.localCandidateId);
      const remote = stats.get(row.remoteCandidateId);
      selected = {
        localPort: local.port,
        remotePort: remote.port,
        remoteAddress: remote.address || remote.ip,
        protocol: local.protocol,
        remoteType: remote.candidateType,
      };
    }
    return { ...observed, connected: peer.connectionState === 'connected', selected };
  },
  channelClosed() {
    return channel?.readyState === 'closed';
  },
  cut() {
    clearInterval(drawing);
    track?.stop();
    channel?.close();
    peer.close();
    return peer.connectionState === 'closed' && (!track || track.readyState === 'ended');
  },
};
void 0;
