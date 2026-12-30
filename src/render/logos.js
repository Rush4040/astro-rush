// Helmet marks, drawn in code. Each fills a 256 x 256 square facing right.
const P = {
  orbit(x) { x.moveTo(228, 128); x.quadraticCurveTo(170, 74, 92, 92); x.lineTo(50, 56); x.lineTo(62, 108); x.lineTo(22, 128); x.lineTo(62, 148); x.lineTo(50, 200); x.lineTo(92, 164); x.quadraticCurveTo(170, 182, 228, 128); },
  nova(x) { x.moveTo(232, 150); x.quadraticCurveTo(204, 214, 128, 208); x.quadraticCurveTo(70, 204, 20, 220); x.quadraticCurveTo(50, 186, 58, 164); x.quadraticCurveTo(36, 160, 14, 166); x.quadraticCurveTo(44, 132, 66, 118); x.quadraticCurveTo(52, 104, 30, 98); x.quadraticCurveTo(92, 84, 122, 46); x.quadraticCurveTo(126, 80, 142, 92); x.quadraticCurveTo(166, 78, 170, 40); x.quadraticCurveTo(232, 90, 232, 150); },
  luna(x) { x.moveTo(236, 142); x.lineTo(176, 112); x.lineTo(150, 40); x.lineTo(118, 92); x.lineTo(70, 60); x.lineTo(78, 112); x.lineTo(20, 120); x.lineTo(66, 148); x.lineTo(34, 196); x.lineTo(104, 186); x.lineTo(150, 214); x.lineTo(166, 178); x.lineTo(222, 176); },
  titan(x) { x.moveTo(40, 60); x.lineTo(216, 60); x.lineTo(216, 104); x.lineTo(152, 104); x.lineTo(152, 206); x.lineTo(104, 206); x.lineTo(104, 104); x.lineTo(40, 104); },
  eclipse(x) { x.arc(120, 128, 96, .55, 5.73); x.arc(158, 128, 74, 5.45, .83, true); },
  mars(x) { x.moveTo(20, 118); x.quadraticCurveTo(128, 14, 236, 118); x.quadraticCurveTo(180, 78, 146, 80); x.lineTo(146, 216); x.lineTo(110, 216); x.lineTo(110, 80); x.quadraticCurveTo(76, 78, 20, 118); },
  comet(x) { x.moveTo(36, 196); x.lineTo(24, 80); x.lineTo(82, 128); x.lineTo(128, 46); x.lineTo(174, 128); x.lineTo(232, 80); x.lineTo(220, 196); },
  pulsar(x) { x.moveTo(236, 104); x.quadraticCurveTo(160, 40, 72, 62); x.quadraticCurveTo(24, 84, 30, 140); x.quadraticCurveTo(40, 190, 92, 206); x.lineTo(84, 150); x.lineTo(120, 170); x.lineTo(128, 216); x.lineTo(150, 164); x.lineTo(180, 160); x.lineTo(190, 200); x.lineTo(206, 150); } };
export function logo(x, id, fill, edge) { x.save(); x.lineJoin = 'round'; x.beginPath(); (P[id] || P.orbit)(x); x.closePath(); x.strokeStyle = edge; x.lineWidth = 20; x.stroke(); x.fillStyle = fill; x.fill(); x.restore(); }
