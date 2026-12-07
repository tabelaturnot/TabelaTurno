import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  CYCLE_LENGTH,
  GROUPS,
  REF_DAY_NUMBER,
  formatIsoDate,
  fromDayNumber,
  getCycleIndex,
  getLocalTodayDayNumber,
  getNationalHolidaysForYear,
  getShiftsForDayNumber,
  isNationalHoliday,
  parseIsoDate,
  toDayNumber,
} from "../shift-schedule.js";

test("confirma datas de referência informadas pelo usuário", () => {
  assert.deepEqual(GROUPS, ["G1", "G2", "G3", "G4", "G5"]);
  assert.deepEqual(getShiftsForDayNumber(toDayNumber(2026, 12, 7)), ["F", "F", "F", "19", "7"]);
  assert.deepEqual(getShiftsForDayNumber(toDayNumber(2026, 12, 8)), ["F", "F", "F", "19", "7"]);
  assert.deepEqual(getShiftsForDayNumber(toDayNumber(2026, 12, 9)), ["7", "F", "F", "F", "19"]);
});

test("virada de mês e virada de ano mantêm continuidade de 1 dia", () => {
  const transitions = [
    [[2026, 1, 31], [2026, 2, 1]],
    [[2026, 2, 28], [2026, 3, 1]],
    [[2026, 4, 30], [2026, 5, 1]],
    [[2026, 12, 31], [2027, 1, 1]],
    [[2023, 12, 31], [2024, 1, 1]],
  ];

  for (const [[y1, m1, d1], [y2, m2, d2]] of transitions) {
    const n1 = toDayNumber(y1, m1, d1);
    const n2 = toDayNumber(y2, m2, d2);
    assert.equal(n2 - n1, 1);
    assert.equal(getCycleIndex(n2), (getCycleIndex(n1) + 1) % CYCLE_LENGTH);
  }
});

test("29/02 em anos bissextos e anos não bissextos", () => {
  const feb28_2024 = toDayNumber(2024, 2, 28);
  const feb29_2024 = toDayNumber(2024, 2, 29);
  const mar01_2024 = toDayNumber(2024, 3, 1);
  assert.equal(feb29_2024 - feb28_2024, 1);
  assert.equal(mar01_2024 - feb29_2024, 1);
  assert.deepEqual(fromDayNumber(feb29_2024), {
    dayNumber: feb29_2024,
    year: 2024,
    month: 2,
    day: 29,
    weekday: 4, // quinta-feira
  });

  const feb29_2028 = toDayNumber(2028, 2, 29);
  assert.equal(fromDayNumber(feb29_2028).month, 2);
  assert.equal(fromDayNumber(feb29_2028).day, 29);

  // Não bissextos: 29/02 não existe
  assert.equal(parseIsoDate("2025-02-29"), null);
  assert.equal(parseIsoDate("2026-02-29"), null);
  assert.equal(parseIsoDate("2100-02-29"), null);
});

test("datas anteriores à referência retrocedem corretamente no ciclo de 35 dias", () => {
  // 1 dia antes de 2026-12-07 (idx 14) -> idx 13: F F 19 7 F
  assert.deepEqual(getShiftsForDayNumber(REF_DAY_NUMBER - 1), ["F", "F", "19", "7", "F"]);
  // 15 dias antes de idx 14 -> idx 34: 7 F F F 19
  assert.deepEqual(getShiftsForDayNumber(REF_DAY_NUMBER - 15), ["7", "F", "F", "F", "19"]);
  // 35 dias antes -> mesmo turno
  assert.deepEqual(getShiftsForDayNumber(REF_DAY_NUMBER - 35), getShiftsForDayNumber(REF_DAY_NUMBER));
  // Vários anos antes (2018-06-15): passo +1 e -35 continuam consistentes
  const past = toDayNumber(2018, 6, 15);
  assert.equal(getCycleIndex(past + 35), getCycleIndex(past));
  assert.equal(getCycleIndex(past - 35), getCycleIndex(past));
  assert.equal(getCycleIndex(past + 1), (getCycleIndex(past) + 1) % CYCLE_LENGTH);
});

test("independência de fuso horário e transição de horário de verão (DST)", () => {
  const timezones = [
    "UTC",
    "America/Sao_Paulo",
    "America/New_York",
    "America/Los_Angeles",
    "Europe/London",
    "Asia/Tokyo",
  ];
  const probeScript = `
    import { toDayNumber, getShiftsForDayNumber, getLocalTodayDayNumber } from "./shift-schedule.js";
    const d1 = toDayNumber(2026, 3, 8);  // DST start US
    const d2 = toDayNumber(2026, 11, 1); // DST end US
    const d3 = toDayNumber(2026, 12, 7);
    const localProbe = getLocalTodayDayNumber(new Date(2026, 11, 7, 23, 59, 59));
    console.log(JSON.stringify({
      s1: getShiftsForDayNumber(d1),
      s2: getShiftsForDayNumber(d2),
      s3: getShiftsForDayNumber(d3),
      localProbe,
      d3,
    }));
  `;

  const expected = JSON.stringify({
    s1: getShiftsForDayNumber(toDayNumber(2026, 3, 8)),
    s2: getShiftsForDayNumber(toDayNumber(2026, 11, 1)),
    s3: getShiftsForDayNumber(toDayNumber(2026, 12, 7)),
    localProbe: toDayNumber(2026, 12, 7),
    d3: toDayNumber(2026, 12, 7),
  });

  for (const tz of timezones) {
    const out = execFileSync(
      process.execPath,
      ["--input-type=module", "-e", probeScript],
      {
        cwd: new URL("..", import.meta.url),
        env: { ...process.env, TZ: tz },
        encoding: "utf8",
      },
    ).trim();
    assert.equal(out, expected, `Divergência no fuso ${tz}`);
  }
});

test("comparação com a saída de referência do código legado em vários anos (2023–2031)", () => {
  // Algoritmo legado extraído exatamente como operava antes da refatoração (para >= 2023-01-23)
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const legacyFirstDay = new Date("2023-01-22 12:00");
  const legacyRows = [
    ["19","7","F","F","F"],["19","7","F","F","F"],["F","19","7","F","F"],["F","19","7","F","F"],
    ["F","F","7","19","F"],["F","F","F","19","7"],["F","F","F","19","7"],["7","F","F","F","19"],
    ["7","F","F","F","19"],["19","7","F","F","F"],["19","7","F","F","F"],["F","7","19","F","F"],
    ["F","F","19","7","F"],["F","F","19","7","F"],["F","F","F","19","7"],["F","F","F","19","7"],
    ["7","F","F","F","19"],["7","F","F","F","19"],["7","19","F","F","F"],["F","19","7","F","F"],
    ["F","19","7","F","F"],["F","F","19","7","F"],["F","F","19","7","F"],["F","F","F","19","7"],
    ["F","F","F","19","7"],["19","F","F","F","7"],["19","7","F","F","F"],["19","7","F","F","F"],
    ["F","19","7","F","F"],["F","19","7","F","F"],["F","F","19","7","F"],["F","F","19","7","F"],
    ["F","F","F","7","19"],["7","F","F","F","19"],["7","F","F","F","19"],
  ];

  // O código legado calculava para `data` e incrementava +1 antes de renderizar.
  // A partir de cursor >= 2023-01-23 (estritamente após 2023-01-22 12:00, evitando o bug de Math.abs na borda),
  // todas as datas renderizadas (>= 2023-01-24) coincidem com o novo cálculo UTC.
  let cursor = new Date(2023, 0, 23);
  let checked = 0;
  for (let block = 0; block < 100; block++) {
    const dt0 = new Date(cursor);
    dt0.setHours(0, 0, 0, 0);
    let diffDays = Math.ceil(Math.abs(dt0.getTime() - legacyFirstDay.getTime()) / MS_PER_DAY);
    for (let i = 0; i < 30; i++) {
      const legacyShift = legacyRows[diffDays % legacyRows.length];
      diffDays++;
      cursor.setDate(cursor.getDate() + 1);

      const dayNum = toDayNumber(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate());
      const newShift = getShiftsForDayNumber(dayNum);
      assert.deepEqual(
        newShift,
        legacyShift,
        `Diferença na data ${formatIsoDate(dayNum)}`,
      );
      checked++;
    }
  }
  assert.equal(checked, 3000);
});

test("feriados nacionais fixos e móveis em anos passados e futuros", () => {
  // Móveis 2023, 2024, 2025 que constavam no legado
  assert.equal(isNationalHoliday(toDayNumber(2023, 2, 21)), true);
  assert.equal(isNationalHoliday(toDayNumber(2023, 4, 7)), true);
  assert.equal(isNationalHoliday(toDayNumber(2023, 6, 8)), true);
  assert.equal(isNationalHoliday(toDayNumber(2024, 2, 13)), true);
  assert.equal(isNationalHoliday(toDayNumber(2024, 3, 29)), true);
  assert.equal(isNationalHoliday(toDayNumber(2024, 5, 30)), true);
  assert.equal(isNationalHoliday(toDayNumber(2025, 3, 4)), true);
  assert.equal(isNationalHoliday(toDayNumber(2025, 4, 18)), true);
  assert.equal(isNationalHoliday(toDayNumber(2025, 6, 19)), true);

  // 2026 e 2027 (Carnaval 17/02/2026, Sexta-Santa 03/04/2026, Corpus Christi 04/06/2026)
  assert.equal(isNationalHoliday(toDayNumber(2026, 2, 17)), true);
  assert.equal(isNationalHoliday(toDayNumber(2026, 4, 3)), true);
  assert.equal(isNationalHoliday(toDayNumber(2026, 6, 4)), true);

  // Consciência Negra nacional a partir de 2024
  assert.equal(isNationalHoliday(toDayNumber(2023, 11, 20)), false);
  assert.equal(isNationalHoliday(toDayNumber(2024, 11, 20)), true);
  assert.equal(isNationalHoliday(toDayNumber(2026, 11, 20)), true);

  // Fixos com 1 dígito (corrigidos frente ao bug do legado)
  assert.equal(isNationalHoliday(toDayNumber(2026, 1, 1)), true);
  assert.equal(isNationalHoliday(toDayNumber(2026, 5, 1)), true);
  assert.equal(isNationalHoliday(toDayNumber(2026, 9, 7)), true);
  assert.equal(isNationalHoliday(toDayNumber(2026, 11, 2)), true);
  assert.ok(getNationalHolidaysForYear(2020).has(toDayNumber(2020, 12, 25)));
});
