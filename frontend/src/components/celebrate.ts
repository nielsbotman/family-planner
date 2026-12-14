import confetti from "canvas-confetti";

export function celebrate(color: string) {
  const colors = [color, "#FACC15", "#FFFFFF"];
  confetti({ particleCount: 160, spread: 100, origin: { y: 0.6 }, colors });
  setTimeout(() => confetti({ particleCount: 80, angle: 60, spread: 70, origin: { x: 0 }, colors }), 250);
  setTimeout(() => confetti({ particleCount: 80, angle: 120, spread: 70, origin: { x: 1 }, colors }), 400);
}
