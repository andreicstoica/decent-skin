import type { ShotDetail } from "../api/useShots";

export const milky = {
  title: "Flow profile for milky drinks", beverage_type: "espresso", target_weight: 36,
  steps: [
    { name: "Fill", seconds: 5, transition: "fast", pump: "flow", flow: 6 },
    { name: "Soak", seconds: 3, transition: "fast", pump: "pressure", pressure: 2 },
    { name: "Extract", seconds: 10, transition: "fast", pump: "pressure", pressure: 9 },
    { name: "Finish", seconds: 12, transition: "fast", pump: "flow", flow: 2 },
  ],
};
export const turbo = {
  title: "Sey Turbo", beverage_type: "espresso", target_weight: 40,
  steps: [
    { name: "Fill", seconds: 4, transition: "fast", pump: "flow", flow: 7 },
    { name: "Extract", seconds: 8, transition: "fast", pump: "pressure", pressure: 6 },
    { name: "Finish", seconds: 6, transition: "fast", pump: "flow", flow: 3.4 },
  ],
};

export const extraProfiles = [
  { id: "p-classic", title: "Classic 9 bar", target_weight: 36, steps: [
    { name: "Fill", seconds: 6, pump: "flow", flow: 4 },
    { name: "Extract", seconds: 24, pump: "pressure", pressure: 9 },
  ] },
  { id: "p-bloom", title: "Blooming espresso", target_weight: 45, steps: [
    { name: "Fill", seconds: 5, pump: "flow", flow: 6 },
    { name: "Bloom", seconds: 20, pump: "pressure", pressure: 1 },
    { name: "Extract", seconds: 22, pump: "pressure", pressure: 8 },
  ] },
  { id: "p-lever", title: "Lever", target_weight: 38, steps: [
    { name: "Fill", seconds: 7, pump: "flow", flow: 5 },
    { name: "Peak", seconds: 8, pump: "pressure", pressure: 9 },
    { name: "Decline", seconds: 10, pump: "pressure", pressure: 6 },
    { name: "Finish", seconds: 7, pump: "pressure", pressure: 4 },
  ] },
].map(({ id, title, target_weight, steps }) => ({
  id, profile: { title, target_weight, beverage_type: "espresso", steps: steps.map(step => ({ ...step, transition: "fast" })) },
}));

const round = (x: number) => Math.round(x * 100) / 100;
const rise = (x: number) => 1 / (1 + Math.exp(-x));

// Use the same puck response for the live stream and the saved trace. A
// different resistance shifts first drops and peak pressure between pulls.
export function extraction(title: string, duration: number, grams: number, resistance: number) {
  const fast = title === turbo.title;
  const extra = extraProfiles.find((item) => item.profile.title === title)?.profile;
  const profile = extra ?? (fast ? turbo : milky);
  let end = 0;
  const ends = profile.steps.map(step => (end += step.seconds));
  const fill = ends[0]!;
  const ramp = extra ? ends[extra.steps.length === 3 ? 1 : 0]! : fast ? 4 : 8;
  const finish = fast ? 12 : 18;
  const first = ramp + resistance;
  const volume = (t: number) => Math.log1p(Math.exp(t - first)) * (0.82 + 0.18 * t / duration);
  const factor = grams / (volume(duration) - volume(0));
  const weightAt = (t: number) => factor * (volume(t) - volume(0));
  return (t: number) => {
    const frame = ends.findIndex(limit => t < limit);
    const profileFrame = frame < 0 ? ends.length - 1 : frame;
    const step = profile.steps[profileFrame]!;
    const soak = rise((t - fill + 1) * 2);
    const peak = rise((t - first - 1) * 1.65);
    const decline = rise((t - finish - 2) * 0.48);
    const ripple = Math.sin(t * 3.8 + resistance) * 0.07 + Math.sin(t * 1.5) * 0.09;
    const pressure = 2 * soak + ((fast ? 4 : 7) + resistance) * peak - (fast ? 2 : 3.5) * decline
      + 1.8 * Math.exp(-(((t - fill) / 1.1) ** 2)) + ripple;
    const flow = (fast ? 7 : 6) * rise((t - 0.7) * 5) * (1 - soak) + 0.55 * soak
      + (fast ? 2.8 : 1.45) * peak + 1.6 * Math.exp(-(((t - first) / 1.3) ** 2)) + ripple;
    return {
      pressure: round(Math.max(0, extra && step.pressure != null ? step.pressure + ripple : pressure)),
      flow: round(Math.max(0, extra && step.flow != null ? step.flow * rise((t - 0.7) * 5) + ripple : flow)),
      targetPressure: step.pressure ?? 0, targetFlow: step.flow ?? 0, profileFrame,
      weight: round(weightAt(t)), weightFlow: round((weightAt(t) - weightAt(Math.max(0, t - 0.2))) * 5),
      substate: t < ramp ? "preinfusion" : "pouring",
    };
  };
}

export function measurements(start: number, seconds: number, sample: ReturnType<typeof extraction>, scaleConnected = true) {
  return Array.from({ length: Math.ceil(seconds * 5) + 2 }, (_, i) => {
    const t = Math.min(seconds, i / 5);
    const done = i === Math.ceil(seconds * 5) + 1;
    const { weight, weightFlow, substate, ...values } = sample(t);
    const timestamp = new Date(start + Math.round(t * 1000) + (done ? 200 : 0)).toISOString();
    return {
      machine: { timestamp, state: { substate: done ? "pouringDone" : substate }, ...values },
      scale: scaleConnected ? { weight, weightFlow } : undefined,
    };
  });
}

const coffees = [
  ["neon", "Neon Sorbet", "September", "Ethiopia", "Natural", "Peach rings, jasmine and a long honey finish."],
  ["sey", "Worka", "Sey", "Ethiopia", "Washed", "Bergamot and white tea. Silky as it cooled."],
  ["rosa", "La Rosa", "Passenger", "Colombia", "Washed", "Red apple, brown sugar and almond."],
  ["luna", "Finca El Sol", "Luna", "Costa Rica", "Honey", "Apricot jam with a little toasted hazelnut."],
  ["maua", "Maua", "Tim Wendelboe", "Kenya", "Washed", "Blackcurrant and grapefruit zest."],
] as const;

export function mockHistory(now = Date.now()) {
  const day = 86_400_000;
  const beans = coffees.map(([key, name, roaster, country, processing]) =>
    ({ id: "bean-" + key, name, roaster, country, processing }));
  const batches = coffees.map(([key], i) => ({
    id: "batch-" + key, beanId: "bean-" + key, roastDate: new Date(now - (15 + i * 6) * day).toISOString(),
    weightRemaining: [180, 250, 94, 126, 60][i], frozen: i === 1 || i === 4,
  }));
  const shots = Array.from({ length: 22 }, (_, i) => {
    const [key, coffeeName, coffeeRoaster, , , note] = coffees[Math.floor(i / 5)]!;
    const profile = i % 3 === 1 ? turbo : milky;
    const date = new Date(now - (1 + Math.floor(i / 2)) * day);
    date.setHours(i % 2 ? 7 : 13, (17 * i + 8) % 60, 0, 0);
    const resistance = Math.sin(i * 2.3 + 1) * 0.85;
    const seconds = round((profile === turbo ? 17 : 28) + resistance * 1.6);
    const actualYield = round(profile.target_weight + Math.cos(i * 3) * 0.4);
    const actualDoseWeight = round(18 + Math.sin(i) * 0.1);
    const drinkTds = round((profile === turbo ? 9.1 : 10.1) + resistance * 0.65);
    const sour = resistance < -0.4;
    return {
      id: "shot-sample-" + i, timestamp: date.toISOString(), stopReason: "targetWeight",
      workflow: { profile, context: {
        coffeeName, coffeeRoaster, beanBatchId: "batch-" + key,
        grinderSetting: ((profile === turbo ? 15 : 12) - resistance).toFixed(1),
        grinderModel: "Niche Zero", grinderId: "grinder-niche", targetDoseWeight: 18, targetYield: profile.target_weight,
      } },
      measurements: measurements(date.getTime(), seconds, extraction(profile.title, seconds, actualYield, resistance)),
      annotations: {
        actualDoseWeight, actualYield, drinkTds, drinkEy: round(drinkTds * actualYield / actualDoseWeight),
        enjoyment: sour ? 6 : i % 3 === 0 ? 9 : 8, espressoNotes: sour ? "Sharp, short finish. Try a touch finer." : note,
        extras: { acidity: sour ? "High" : "Right", bitterness: "Low", body: sour ? "Thin" : "Right",
          clarity: sour ? "Mixed" : "Clear", flowLooked: sour ? "Spritzy" : "Even" },
      },
    } satisfies ShotDetail;
  });
  return { beans, batches, shots };
}
