let targetReserveCentavos = null;
let liquidCashCentavos = null;
let monthlyRentReceivedCentavos = null;
let monthlyCommittedCentavos = null;
let monthlyAvailableCentavos = null;
let monthlyReserveTopUpCentavos = null;
let monthlyInvestableCentavos = null;
let monthlySetAsideCentavos = null;
let purposeAnswer = "";
let selectedHorizon = "";
let selectedRiskAnswer = "";
const simulatedContribution = { amountCentavos: null, status: "pending" };

const bucketDetails = [
  {
    key: "short",
    name: "Short term",
    explanation: "Money you may need soon. It moves very little, and it is there when you ask for it.",
    color: "short",
  },
  {
    key: "medium",
    name: "Medium term",
    explanation: "Money you can leave for a few years. It moves more, and it has time to recover.",
    color: "medium",
  },
  {
    key: "long",
    name: "Long term",
    explanation: "Money you will not touch. It moves the most, and the years do the work.",
    color: "long",
  },
];

const horizonLabels = {
  underTwoYears: "Under 2 years",
  twoToFiveYears: "2 to 5 years",
  overFiveYears: "Over 5 years",
};

const riskLabels = {
  sell: "I would sell",
  hold: "I would hold",
  investMore: "I would invest more",
};

const projectionMonths = [12, 36, 60];
const growthFactorScale = 1_000_000_000_000n;
const annualRates = {
  short: 0.063,
  medium: 0.092,
  long: 0.12,
  bank: 0,
};

function deriveMonthlyGrowthFactor(annualRate) {
  // Convert the annual rate to its gross monthly multiplier, then scale it once so balance growth never uses floating point.
  const monthlyGrowthFactor = (1 + annualRate) ** (1 / 12);
  return BigInt(Math.round(monthlyGrowthFactor * Number(growthFactorScale)));
}

const monthlyGrowthFactors = {
  short: deriveMonthlyGrowthFactor(annualRates.short),
  medium: deriveMonthlyGrowthFactor(annualRates.medium),
  long: deriveMonthlyGrowthFactor(annualRates.long),
  bank: deriveMonthlyGrowthFactor(annualRates.bank),
};

function getSuggestedPercentages(horizon, riskAnswer) {
  // This is the SPEC's starting mix (Money rule 1); the risk answer adjusts it afterwards (Money rule 2).
  const percentagesByHorizon = {
    underTwoYears: { short: 100, medium: 0, long: 0 },
    twoToFiveYears: { short: 40, medium: 40, long: 20 },
    overFiveYears: { short: 20, medium: 30, long: 50 },
  };

  const horizonPercentages = percentagesByHorizon[horizon];
  const percentages = { ...horizonPercentages };

  // The horizon sets the starting mix; risk shifts cannot exceed the source or enter a zero-weight destination.
  if (riskAnswer === "sell") {
    const shortDestinationRoom = horizonPercentages.short > 0
      ? 100 - percentages.short
      : 0;
    const shift = Math.min(20, percentages.long, shortDestinationRoom);
    percentages.long -= shift;
    percentages.short += shift;
  } else if (riskAnswer === "investMore") {
    const longDestinationRoom = horizonPercentages.long > 0
      ? 100 - percentages.long
      : 0;
    const shift = Math.min(10, percentages.short, longDestinationRoom);
    percentages.short -= shift;
    percentages.long += shift;
  }

  return percentages;
}

function splitAmountIntoBuckets(amountCentavos, percentages) {
  const isValidAmount = typeof amountCentavos === "bigint"
    ? amountCentavos >= 0n
    : Number.isSafeInteger(amountCentavos) && amountCentavos >= 0;
  if (!isValidAmount) {
    throw new RangeError("The amount must be a non-negative whole number of centavos.");
  }

  // Integer centavos avoid fractional-centavo rounding in money calculations.
  const totalCentavos = BigInt(amountCentavos);
  // This calculates each bucket's share; any leftover centavos are assigned below.
  const buckets = bucketDetails.map((bucket) => ({
    ...bucket,
    percentage: percentages[bucket.key],
    amountCentavos: (totalCentavos * BigInt(percentages[bucket.key])) / 100n,
  }));

  // Integer division floors each share; the remainder goes to the largest share, with spec order resolving ties.
  const allocatedCentavos = buckets.reduce((sum, bucket) => sum + bucket.amountCentavos, 0n);
  const remainderCentavos = totalCentavos - allocatedCentavos;
  let remainderBucket = buckets[0];

  for (const bucket of buckets.slice(1)) {
    if (bucket.percentage > remainderBucket.percentage) {
      remainderBucket = bucket;
    }
  }

  remainderBucket.amountCentavos += remainderCentavos;
  return buckets;
}

function projectBalances(confirmedAmountCentavos, percentages) {
  const monthlyContributions = splitAmountIntoBuckets(confirmedAmountCentavos, percentages);
  const balances = { short: 0n, medium: 0n, long: 0n, bank: 0n };
  const results = { short: {}, medium: {}, long: {}, bank: {} };

  for (let month = 1; month <= projectionMonths.at(-1); month += 1) {
    for (const bucket of bucketDetails) {
      // Round each bucket's fixed-point growth to the nearest centavo before adding this month's contribution.
      balances[bucket.key] = (balances[bucket.key] * monthlyGrowthFactors[bucket.key] + growthFactorScale / 2n)
        / growthFactorScale;
      balances[bucket.key] += monthlyContributions.find((contribution) => contribution.key === bucket.key).amountCentavos;
    }

    // The bank earns 0%; add the same month's full contribution after growth, as the spec requires.
    balances.bank = (balances.bank * monthlyGrowthFactors.bank + growthFactorScale / 2n) / growthFactorScale;
    balances.bank += BigInt(confirmedAmountCentavos);

    if (projectionMonths.includes(month)) {
      for (const key of Object.keys(balances)) {
        results[key][month] = balances[key];
      }
    }
  }

  return results;
}

function renderProjection(confirmedAmountCentavos) {
  const percentages = getSuggestedPercentages(selectedHorizon, selectedRiskAnswer);
  const results = projectBalances(confirmedAmountCentavos, percentages);

  for (const key of Object.keys(results)) {
    for (const month of projectionMonths) {
      document.querySelector(`#projection-${key}-${month}`).textContent = formatCentavosAsMXN(results[key][month]);
    }
  }

  for (const month of projectionMonths) {
    const totalCentavos = results.short[month] + results.medium[month] + results.long[month];
    document.querySelector(`#projection-total-${month}`).textContent = formatCentavosAsMXN(totalCentavos);
    document.querySelector(`#projection-ahead-${month}`).textContent = formatCentavosAsMXN(totalCentavos - results.bank[month]);
  }

  document.querySelector("#projection-section").hidden = false;
}

function formatCentavosAsMXN(amountCentavos) {
  // Division and remainder by 100 separate whole pesos from centavos for display.
  const pesos = amountCentavos / 100n;
  const remainingCentavos = (amountCentavos % 100n).toString().padStart(2, "0");
  const formattedPesos = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 }).format(pesos);

  return `MXN ${formattedPesos}.${remainingCentavos}`;
}

function formatCentavosAsPesoInput(amountCentavos) {
  // Separate integer pesos and centavos so the prefilled peso input round-trips through the shared parser exactly.
  const pesos = amountCentavos / 100n;
  const centavos = (amountCentavos % 100n).toString().padStart(2, "0");
  return `${pesos}.${centavos}`;
}

function parsePesosAsCentavos(amountText) {
  const cleanedAmount = amountText.trim().replace(/[\s,]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleanedAmount)) {
    return null;
  }

  const [pesosText, centavosText = ""] = cleanedAmount.split(".");
  // Convert the typed pesos and optional decimal digits directly to integer centavos without floating-point money math.
  return BigInt(pesosText) * 100n + BigInt(centavosText.padEnd(2, "0") || "0");
}

function parseWholeNumber(numberText) {
  const cleanedText = numberText.trim();
  if (!/^\d+$/.test(cleanedText)) {
    return null;
  }
  return BigInt(cleanedText);
}

function parseVacancyMonthsAsTenths(numberText) {
  const cleanedText = numberText.trim();
  if (!/^\d+(?:\.\d)?$/.test(cleanedText)) {
    return null;
  }

  const [wholeText, tenthText = ""] = cleanedText.split(".");
  // Vacancy months is a plain quantity in tenths of a month, not money, so it stays integer arithmetic.
  return BigInt(wholeText) * 10n + BigInt(tenthText || "0");
}

function roundPositiveQuotient(numeratorCentavos, divisor) {
  // Round an exact integer-centavo division to the nearest centavo; a remainder at least half of the divisor rounds up.
  if (numeratorCentavos < 0n) {
    throw new RangeError("The division numerator must not be negative.");
  }
  if (divisor <= 0n) {
    throw new RangeError("The division divisor must be greater than zero.");
  }
  const quotient = numeratorCentavos / divisor;
  const remainder = numeratorCentavos % divisor;
  return remainder * 2n >= divisor ? quotient + 1n : quotient;
}

function calculateReserve(monthlyRentCentavos, unitCount, vacancyTenths, repairPercentage, propertyTaxCentavos) {
  // Guard the unit count first because it divides total monthly rent to find the average rent for one unit.
  if (unitCount < 1n) {
    throw new RangeError("The number of rental units must be at least 1.");
  }

  // Vacancy allowance = vacancy months × average monthly rent per unit; vacancy tenths are divided only at this final centavo rounding step.
  const vacancyAllowanceCentavos = roundPositiveQuotient(
    monthlyRentCentavos * vacancyTenths,
    unitCount * 10n,
  );

  // Repair allowance = the editable whole percentage of ANNUAL rent. Annual rent is total monthly rent × 12.
  const annualRentCentavos = monthlyRentCentavos * 12n;
  const repairAllowanceCentavos = roundPositiveQuotient(
    annualRentCentavos * repairPercentage,
    100n,
  );

  const targetCentavos = vacancyAllowanceCentavos + repairAllowanceCentavos + propertyTaxCentavos;
  return { vacancyAllowanceCentavos, repairAllowanceCentavos, propertyTaxCentavos, targetCentavos };
}

const reserveSizeStep = document.querySelector("#reserve-size-step");
const reserveLocateStep = document.querySelector("#reserve-locate-step");
const reserveSizeForm = document.querySelector("#reserve-size-form");
const reserveSizeError = document.querySelector("#reserve-size-error");

reserveSizeForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const unitCount = parseWholeNumber(document.querySelector("#unit-count").value);
  const monthlyRent = parsePesosAsCentavos(document.querySelector("#total-monthly-rent").value);
  const propertyTax = parsePesosAsCentavos(document.querySelector("#annual-property-tax").value);
  const vacancyText = document.querySelector("#vacancy-months").value.trim();
  const repairText = document.querySelector("#repair-percentage").value.trim();
  const vacancyTenths = parseVacancyMonthsAsTenths(vacancyText);
  const repairPercentage = parseWholeNumber(repairText);

  if (unitCount === null || monthlyRent === null || propertyTax === null || vacancyTenths === null || repairPercentage === null) {
    reserveSizeError.textContent = "Enter whole numbers for units and repair percentage. Enter vacancy months with no more than one decimal place. Enter every money amount in pesos with no more than two decimal places.";
    reserveSizeError.hidden = false;
    return;
  }

  if (unitCount < 1n) {
    reserveSizeError.textContent = "Enter at least 1 rental unit. The unit count must be valid before it is used to divide the rent.";
    reserveSizeError.hidden = false;
    return;
  }

  if (monthlyRent < 0n || propertyTax < 0n || vacancyTenths < 0n || repairPercentage < 0n) {
    reserveSizeError.textContent = "Amounts and counts cannot be negative.";
    reserveSizeError.hidden = false;
    return;
  }

  const reserve = calculateReserve(monthlyRent, unitCount, vacancyTenths, repairPercentage, propertyTax);
  targetReserveCentavos = reserve.targetCentavos;

  savedReserveSetup = {
    unitCount: unitCount.toString(),
    monthlyRentCentavos: monthlyRent.toString(),
    propertyTaxCentavos: propertyTax.toString(),
    vacancyTenths: vacancyTenths.toString(),
    repairPercentage: repairPercentage.toString(),
    targetReserveCentavos: reserve.targetCentavos.toString(),
  };

  document.querySelector("#vacancy-allowance").textContent = formatCentavosAsMXN(reserve.vacancyAllowanceCentavos);
  document.querySelector("#repair-allowance").textContent = formatCentavosAsMXN(reserve.repairAllowanceCentavos);
  document.querySelector("#property-tax-allowance").textContent = formatCentavosAsMXN(reserve.propertyTaxCentavos);
  document.querySelector("#target-reserve").textContent = formatCentavosAsMXN(reserve.targetCentavos);
  reserveSizeError.hidden = true;
  document.querySelector("#reserve-size-result").hidden = false;
  document.querySelector("#continue-to-locate").focus();
});

document.querySelector("#continue-to-locate").addEventListener("click", () => {
  reserveSizeStep.hidden = true;
  reserveLocateStep.hidden = false;
  document.querySelector("#reserve-locate-title").focus();
});

document.querySelector("#reserve-locate-back").addEventListener("click", () => {
  reserveLocateStep.hidden = true;
  reserveSizeStep.hidden = false;
  document.querySelector("#reserve-size-title").focus();
});

const reserveLocateForm = document.querySelector("#reserve-locate-form");
const reserveLocateError = document.querySelector("#reserve-locate-error");

reserveLocateForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  liquidCashCentavos = parsePesosAsCentavos(document.querySelector("#liquid-cash").value);

  if (liquidCashCentavos === null) {
    reserveLocateError.textContent = "Enter the liquid cash in pesos, using no more than two decimal places.";
    reserveLocateError.hidden = false;
    return;
  }

  if (liquidCashCentavos < 0n) {
    reserveLocateError.textContent = "Liquid cash cannot be negative.";
    reserveLocateError.hidden = false;
    return;
  }

  const vacancyTenths = BigInt(savedReserveSetup.vacancyTenths);
  const result = await requestUserData("reserve_setup?on_conflict=user_id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: {
      units: wholeNumberForJson(savedReserveSetup.unitCount, "Units"),
      monthly_rent_cents: savedReserveSetup.monthlyRentCentavos,
      annual_property_tax_cents: savedReserveSetup.propertyTaxCentavos,
      vacancy_months_tenths: wholeNumberForJson(vacancyTenths, "Vacancy months in tenths"),
      repair_percent: wholeNumberForJson(savedReserveSetup.repairPercentage, "Repair percentage"),
      reserve_target_cents: savedReserveSetup.targetReserveCentavos,
      reserve_level_cents: liquidCashCentavos.toString(),
    },
  });
  if (!result.ok) {
    reserveLocateError.textContent = dataRequestMessage("save the reserve setup", result);
    reserveLocateError.hidden = false;
    return;
  }

  renderMemoryRecord();

  reserveLocateError.hidden = true;
  const comparison = document.querySelector("#reserve-comparison");
  const title = document.querySelector("#reserve-comparison-title");
  const amount = document.querySelector("#reserve-comparison-amount");
  const copy = document.querySelector("#reserve-comparison-copy");

  if (liquidCashCentavos < targetReserveCentavos) {
    title.textContent = "Reserve shortfall";
    amount.textContent = formatCentavosAsMXN(targetReserveCentavos - liquidCashCentavos);
    copy.textContent = "This is the amount needed to bring the cash held liquid up to the target reserve.";
  } else if (liquidCashCentavos > targetReserveCentavos) {
    title.textContent = "Money that has been sitting idle";
    amount.textContent = formatCentavosAsMXN(liquidCashCentavos - targetReserveCentavos);
    copy.textContent = "This excess is above the reserve target and may have been sitting idle in cash.";
  } else {
    title.textContent = "Reserve fully located";
    amount.textContent = formatCentavosAsMXN(0n);
    copy.textContent = "The liquid cash held today exactly matches the target reserve.";
  }

  comparison.hidden = false;
  document.querySelector("#continue-after-reserve").focus();
});

document.querySelector("#continue-after-reserve").addEventListener("click", () => {
  reserveLocateStep.hidden = true;
  document.querySelector("#income-step").hidden = false;
  document.querySelector("#income-title").focus();
});

const incomeStep = document.querySelector("#income-step");
const incomeForm = document.querySelector("#income-form");
const incomeError = document.querySelector("#income-error");
const answersStep = document.querySelector("#answers-step");
const answersForm = document.querySelector("#answers-form");
const answersError = document.querySelector("#answers-error");
const allocationSection = document.querySelector(".allocation");
const contributionAmountInput = document.querySelector("#contribution-amount");

document.querySelector("#answers-back").addEventListener("click", () => {
  answersStep.hidden = true;
  incomeStep.hidden = false;
  document.querySelector("#income-title").focus();
});

incomeForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const rentReceived = parsePesosAsCentavos(document.querySelector("#monthly-rent-received").value);
  const committed = parsePesosAsCentavos(document.querySelector("#monthly-committed").value);
  if (rentReceived === null || committed === null) {
    incomeError.textContent = "Enter both monthly amounts in pesos, using no more than two decimal places.";
    incomeError.hidden = false;
    return;
  }
  if (rentReceived < 0n || committed < 0n) {
    incomeError.textContent = "Rent received and committed amounts cannot be negative.";
    incomeError.hidden = false;
    return;
  }

  monthlyRentReceivedCentavos = rentReceived;
  monthlyCommittedCentavos = committed;
  monthCompletionApplied = false;
  // Available is rent received minus what is already committed; it may be negative and is shown rather than hidden.
  monthlyAvailableCentavos = rentReceived - committed;

  if (liquidCashCentavos < targetReserveCentavos) {
    const shortfallCentavos = targetReserveCentavos - liquidCashCentavos;
    const positiveAvailableCentavos = monthlyAvailableCentavos > 0n ? monthlyAvailableCentavos : 0n;
    // The reserve gets only the smaller of this month's positive available amount and the remaining shortfall.
    monthlyReserveTopUpCentavos = positiveAvailableCentavos < shortfallCentavos
      ? positiveAvailableCentavos
      : shortfallCentavos;
  } else {
    // At or above target, no monthly top-up is taken; the whole positive available amount remains investable.
    monthlyReserveTopUpCentavos = 0n;
  }

  // Investable is available after the top-up. Negative or zero available never becomes negative investable.
  monthlyInvestableCentavos = monthlyAvailableCentavos > monthlyReserveTopUpCentavos
    ? monthlyAvailableCentavos - monthlyReserveTopUpCentavos
    : 0n;

  document.querySelector("#monthly-rent-line").textContent = formatCentavosAsMXN(rentReceived);
  document.querySelector("#monthly-committed-line").textContent = formatCentavosAsMXN(committed);
  document.querySelector("#monthly-available-line").textContent = formatCentavosAsMXN(monthlyAvailableCentavos);

  const reserveStatus = liquidCashCentavos < targetReserveCentavos
    ? `Shortfall: ${formatCentavosAsMXN(targetReserveCentavos - liquidCashCentavos)} · Held: ${formatCentavosAsMXN(liquidCashCentavos)} · Target: ${formatCentavosAsMXN(targetReserveCentavos)}`
    : `At or above target · Held: ${formatCentavosAsMXN(liquidCashCentavos)} · Target: ${formatCentavosAsMXN(targetReserveCentavos)}`;
  document.querySelector("#monthly-reserve-status").textContent = reserveStatus;
  document.querySelector("#monthly-reserve-topup").textContent = formatCentavosAsMXN(monthlyReserveTopUpCentavos);
  document.querySelector("#monthly-investable-line").textContent = formatCentavosAsMXN(monthlyInvestableCentavos);

  incomeError.hidden = true;
  const setAsideControls = document.querySelector("#monthly-setaside-controls");
  const noInvestment = document.querySelector("#monthly-no-investment");

  if (monthlyInvestableCentavos === 0n) {
    setAsideControls.hidden = true;
    noInvestment.hidden = false;
    if (liquidCashCentavos < targetReserveCentavos && monthlyReserveTopUpCentavos > 0n) {
      noInvestment.textContent = "There is nothing to invest this month. The available money went to the reserve to restore the shortfall. Next month's surplus will top up the reserve first; only the remainder can be invested.";
    } else {
      noInvestment.textContent = "There is nothing to invest this month. The available amount was zero or commitments exceeded rent. Next month's surplus will top up the reserve first; only the remainder can be invested.";
    }
  } else {
    setAsideControls.hidden = false;
    noInvestment.hidden = true;
    const setAsideInput = document.querySelector("#monthly-set-aside");
    setAsideInput.value = formatCentavosAsPesoInput(monthlyInvestableCentavos);
  }

  document.querySelector("#monthly-decision").hidden = false;
  document.querySelector(monthlyInvestableCentavos === 0n ? "#monthly-no-investment" : "#monthly-set-aside").focus();
});

const monthlySetAsideForm = document.querySelector("#monthly-setaside-form");
const monthlySetAsideError = document.querySelector("#monthly-setaside-error");

monthlySetAsideForm.addEventListener("submit", (event) => {
  event.preventDefault();

  if (monthlyInvestableCentavos === 0n) {
    return;
  }

  const setAside = parsePesosAsCentavos(document.querySelector("#monthly-set-aside").value);
  if (setAside === null) {
    monthlySetAsideError.textContent = "Enter the amount in pesos, using no more than two decimal places.";
    monthlySetAsideError.hidden = false;
    return;
  }
  if (setAside <= 0n) {
    monthlySetAsideError.textContent = "Enter a positive amount to set aside.";
    monthlySetAsideError.hidden = false;
    return;
  }
  if (setAside > monthlyInvestableCentavos) {
    monthlySetAsideError.textContent = `The amount set aside cannot exceed the investable amount of ${formatCentavosAsMXN(monthlyInvestableCentavos)}.`;
    monthlySetAsideError.hidden = false;
    return;
  }

  monthlySetAsideCentavos = setAside;
  monthlySetAsideError.hidden = true;
  incomeStep.hidden = true;
  answersStep.hidden = false;
  document.querySelector("#answers-title").focus();
});

answersForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const purpose = document.querySelector("#purpose-answer").value.trim();
  const horizon = answersForm.querySelector('input[name="horizon"]:checked')?.value;
  const riskAnswer = answersForm.querySelector('input[name="riskAnswer"]:checked')?.value;
  if (!purpose || !horizon || !riskAnswer) {
    answersError.textContent = "Enter a purpose and choose one time horizon and one response.";
    answersError.hidden = false;
    return;
  }

  purposeAnswer = purpose;
  selectedHorizon = horizon;
  selectedRiskAnswer = riskAnswer;
  contributionAmountInput.value = formatCentavosAsPesoInput(monthlySetAsideCentavos);
  answersError.hidden = true;
  renderAllocation();
  answersStep.hidden = true;
  allocationSection.hidden = false;
  document.querySelector("#page-title").focus();
});

function renderAllocation() {
  const percentages = getSuggestedPercentages(selectedHorizon, selectedRiskAnswer);
  const allocationAmountCentavos = simulatedContribution.status === "confirmed"
    ? simulatedContribution.amountCentavos
    : monthlySetAsideCentavos;
  const buckets = splitAmountIntoBuckets(allocationAmountCentavos, percentages);

  document.querySelector("#scenario-amount").textContent = formatCentavosAsMXN(allocationAmountCentavos);
  document.querySelector("#scenario-purpose").textContent = purposeAnswer;
  document.querySelector("#scenario-horizon").textContent = horizonLabels[selectedHorizon];
  document.querySelector("#scenario-risk").textContent = riskLabels[selectedRiskAnswer];
  document.querySelector("#allocation-total-label").textContent = simulatedContribution.status === "confirmed"
    ? "Total confirmed amount"
    : "Total suggested amount";
  document.querySelector("#allocation-total").textContent = formatCentavosAsMXN(allocationAmountCentavos);

  const bucketList = document.querySelector("#bucket-list");
  bucketList.replaceChildren();
  for (const bucket of buckets) {
    const article = document.createElement("article");
    article.className = "bucket";
    article.style.setProperty("--bucket-color", `var(--${bucket.color})`);

    const copy = document.createElement("div");
    copy.className = "bucket-copy";

    const heading = document.createElement("h3");
    heading.textContent = bucket.name;

    const explanation = document.createElement("p");
    explanation.textContent = bucket.explanation;
    copy.append(heading, explanation);

    const numbers = document.createElement("div");
    numbers.className = "bucket-numbers";

    const amount = document.createElement("strong");
    amount.textContent = formatCentavosAsMXN(bucket.amountCentavos);

    const percentage = document.createElement("span");
    percentage.textContent = `${bucket.percentage}%`;
    numbers.append(amount, percentage);

    const track = document.createElement("div");
    track.className = "share-track";
    track.setAttribute("role", "img");
    track.setAttribute("aria-label", `${bucket.percentage}% allocated to ${bucket.name.toLowerCase()}`);
    track.style.setProperty("--share", `${bucket.percentage}%`);
    const fill = document.createElement("span");
    track.append(fill);

    article.append(copy, numbers, track);
    bucketList.append(article);

    const destination = document.querySelector(`#destination-${bucket.key}`);
    destination.querySelector(".destination-name").textContent = destinationDetails[bucket.key].name;
    destination.querySelector(".destination-reason").textContent = destinationDetails[bucket.key].reason;
    // Reuse the already-split bucket amount; destination naming does not change or recalculate the allocation.
    destination.querySelector(".destination-amount strong").textContent = formatCentavosAsMXN(bucket.amountCentavos);
  }
}

const contributionForm = document.querySelector("#contribution-form");
const contributionStatus = document.querySelector("#contribution-status");
const confirmContributionButton = contributionForm.querySelector("button[type='submit']");

contributionForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const amountText = contributionAmountInput.value.trim();
  const amountCentavos = parsePesosAsCentavos(amountText);
  if (amountCentavos === null) {
    contributionStatus.textContent = "Enter the amount in pesos, using no more than two decimal places. The contribution remains pending.";
    return;
  }

  if (amountCentavos <= 0n) {
    contributionStatus.textContent = "Enter a positive amount. The contribution remains pending.";
    return;
  }

  if (!monthCompletionApplied && savedReserveSetup) {
    // The reserve gets a top-up when available is positive. A drawdown happens only when commitments exceed rent.
    // They are mutually exclusive, so at least one operation is zero in every month.
    const reserveDrawdownCentavos = monthlyCommittedCentavos > monthlyRentReceivedCentavos
      ? monthlyCommittedCentavos - monthlyRentReceivedCentavos
      : 0n;

    let updatedReserveLevelCentavos = liquidCashCentavos + monthlyReserveTopUpCentavos - reserveDrawdownCentavos;
    if (updatedReserveLevelCentavos < 0n) {
      updatedReserveLevelCentavos = 0n;
    }

    const recordedOn = new Date().toLocaleDateString("en-CA");
    const monthResult = await requestUserData("months", {
      method: "POST",
      prefer: "return=minimal",
      body: {
        month_number: wholeNumberForJson(completedMonths.length + 1, "Month number"),
        recorded_on: recordedOn,
        rent_received_cents: monthlyRentReceivedCentavos.toString(),
        committed_cents: monthlyCommittedCentavos.toString(),
        applied_to_reserve_cents: monthlyReserveTopUpCentavos.toString(),
        transferred_cents: amountCentavos.toString(),
      },
    });
    if (!monthResult.ok) {
      contributionStatus.textContent = dataRequestMessage("save this month", monthResult);
      return;
    }

    const reserveResult = await requestUserData(`reserve_setup?user_id=eq.${encodeURIComponent(currentSession.user.id)}`, {
      method: "PATCH",
      prefer: "return=minimal",
      body: { reserve_level_cents: updatedReserveLevelCentavos.toString() },
    });
    if (!reserveResult.ok) {
      document.querySelector("#app-content").hidden = true;
      document.querySelector("#app-actions").hidden = true;
      document.querySelector("#authentication-gate").hidden = false;
      showAuthFeedback("The month may have been recorded, but its reserve update could not be confirmed. Sign in again to reload your saved record.");
      return;
    }

    liquidCashCentavos = updatedReserveLevelCentavos;
    completedMonths.push({
      date: recordedOn,
      rentReceivedCentavos: monthlyRentReceivedCentavos.toString(),
      committedCentavos: monthlyCommittedCentavos.toString(),
      reserveTopUpCentavos: monthlyReserveTopUpCentavos.toString(),
      transferredCentavos: amountCentavos.toString(),
    });
    monthCompletionApplied = true;
    renderMemoryRecord();
  }

  simulatedContribution.amountCentavos = amountCentavos;
  simulatedContribution.status = "confirmed";
  renderAllocation();
  renderProjection(amountCentavos);

  contributionAmountInput.disabled = true;
  confirmContributionButton.disabled = true;
  contributionStatus.textContent = `Confirmed for ${formatCentavosAsMXN(amountCentavos)}. The buckets above now use this amount. No real transfer occurred.`;
});

const executionGuide = document.querySelector("#execution-guide");
const guideScreens = [...document.querySelectorAll(".guide-screen")];
const guideStepCount = document.querySelector("#guide-step-count");
let currentGuideStep = 0;

function showGuideStep(stepIndex) {
  currentGuideStep = stepIndex;
  guideScreens.forEach((screen, index) => {
    screen.hidden = index !== currentGuideStep;
  });
  guideStepCount.textContent = `Step ${currentGuideStep + 1} of ${guideScreens.length}`;
  document.querySelector("#guide-previous").textContent = currentGuideStep === 0
    ? "Back to suggested allocation"
    : "Previous";
  document.querySelector("#guide-next").hidden = currentGuideStep === guideScreens.length - 1;
  document.querySelector("#guide-return").hidden = currentGuideStep !== guideScreens.length - 1;
  guideScreens[currentGuideStep].querySelector("h2").focus();
}

function returnToAllocation() {
  executionGuide.hidden = true;
  allocationSection.hidden = false;
  document.querySelector("#page-title").focus();
}

document.querySelector("#open-guide").addEventListener("click", () => {
  allocationSection.hidden = true;
  executionGuide.hidden = false;
  const guideAmountCentavos = simulatedContribution.status === "confirmed"
    ? simulatedContribution.amountCentavos
    : monthlySetAsideCentavos;
  document.querySelector("#guide-amount").textContent = formatCentavosAsMXN(guideAmountCentavos);
  document.querySelector("#guide-horizon").textContent = horizonLabels[selectedHorizon];
  document.querySelector("#guide-title").focus();
  showGuideStep(0);
});

document.querySelector("#guide-previous").addEventListener("click", () => {
  if (currentGuideStep === 0) {
    returnToAllocation();
    return;
  }
  showGuideStep(currentGuideStep - 1);
});

document.querySelector("#guide-next").addEventListener("click", () => {
  showGuideStep(currentGuideStep + 1);
});

document.querySelector("#guide-return").addEventListener("click", returnToAllocation);

const destinationDetails = {
  short: {
    name: "Demo Money Market Fund — same-day liquidity",
    reason: "It keeps money close and easy to reach when the short horizon may require it soon.",
  },
  medium: {
    name: "Demo Government Bond Fund — 3 year",
    reason: "A three-year path matches money that can remain invested for a few years.",
  },
  long: {
    name: "Demo Diversified Equity Fund",
    reason: "It fits money that can stay invested longer and recover across market changes.",
  },
};

const supabaseBaseUrl = "https://eoeteujcctakevoldqhj.supabase.co";
const supabaseApiKey = "sb_publishable_WVwKBF5TEiF8sAmtpkS6cQ_HjEcZu_d";
const authSessionKey = "unstuckAuthSessionV1";
let currentSession = null;
let sessionRefreshPromise = null;
let creatingAccount = false;
let savedReserveSetup = null;
let completedMonths = [];
let monthCompletionApplied = false;

function showAuthFeedback(message, isError = true) {
  const feedback = document.querySelector("#auth-feedback");
  feedback.textContent = message;
  feedback.hidden = message.length === 0;
  feedback.classList.toggle("is-error", isError);
}

function getSessionFromResponse(data) {
  if (
    !data ||
    typeof data.access_token !== "string" ||
    typeof data.refresh_token !== "string" ||
    !data.user ||
    typeof data.user.id !== "string"
  ) {
    return null;
  }

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Number.isFinite(data.expires_in) ? Date.now() + data.expires_in * 1000 : null,
    user: {
      id: data.user.id,
      email: typeof data.user.email === "string" ? data.user.email : "",
    },
  };
}

function readAuthSession() {
  try {
    const storedSession = localStorage.getItem(authSessionKey);
    if (storedSession === null) {
      return null;
    }

    const session = JSON.parse(storedSession);
    if (
      !session ||
      typeof session.access_token !== "string" ||
      typeof session.refresh_token !== "string" ||
      !session.user ||
      typeof session.user.id !== "string"
    ) {
      return null;
    }
    return session;
  } catch (error) {
    return null;
  }
}

function saveAuthSession(session) {
  try {
    localStorage.setItem(authSessionKey, JSON.stringify(session));
    return true;
  } catch (error) {
    return false;
  }
}

async function requestSupabaseAuth(endpoint, body = null, accessToken = null) {
  try {
    const headers = {
      apikey: supabaseApiKey,
      "Content-Type": "application/json",
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const options = { method: "POST", headers };
    if (body) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(`${supabaseBaseUrl}/auth/v1/${endpoint}`, options);
    let data = null;
    if (response.status !== 204) {
      try {
        data = await response.json();
      } catch (error) {
        console.error("Could not parse Supabase Auth response:", error);
        data = null;
      }
    }
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    console.error("Supabase Auth request failed:", error);
    return { ok: false, status: 0, data: null };
  }
}

async function refreshCurrentSession() {
  if (!currentSession) {
    return false;
  }

  if (!sessionRefreshPromise) {
    sessionRefreshPromise = (async () => {
      const result = await requestSupabaseAuth("token?grant_type=refresh_token", {
        refresh_token: currentSession.refresh_token,
      });
      const refreshedSession = result.ok ? getSessionFromResponse(result.data) : null;
      if (!refreshedSession || !saveAuthSession(refreshedSession)) {
        return false;
      }

      currentSession = refreshedSession;
      return true;
    })();
  }

  try {
    return await sessionRefreshPromise;
  } finally {
    sessionRefreshPromise = null;
  }
}

function signOutExpiredSession() {
  try {
    localStorage.removeItem(authSessionKey);
  } catch (error) {
    // The app still returns to sign-in if session cleanup is unavailable.
  }
  currentSession = null;
  document.querySelector("#app-content").hidden = true;
  document.querySelector("#app-actions").hidden = true;
  document.querySelector("#authentication-gate").hidden = false;
  showAuthFeedback("Your session expired. Sign in again to continue.");
}

async function requestUserData(path, options = {}) {
  const sendRequest = async () => {
    try {
      const headers = {
        apikey: supabaseApiKey,
        Authorization: `Bearer ${currentSession.access_token}`,
      };
      if (options.body) {
        headers["Content-Type"] = "application/json";
      }
      if (options.prefer) {
        headers.Prefer = options.prefer;
      }

      const response = await fetch(`${supabaseBaseUrl}/rest/v1/${path}`, {
        method: options.method || "GET",
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      let data = null;
      if (response.status !== 204) {
        try {
          data = await response.json();
        } catch (error) {
          console.error("Could not parse Supabase data response:", error);
          data = null;
        }
      }
      return { ok: response.ok, status: response.status, data };
    } catch (error) {
      console.error("Supabase data request failed:", error);
      return { ok: false, status: 0, data: null };
    }
  };

  let result = await sendRequest();
  if (result.status !== 401) {
    return result;
  }

  if (!await refreshCurrentSession()) {
    signOutExpiredSession();
    return { ok: false, status: 401, data: null, expired: true };
  }

  result = await sendRequest();
  if (result.status === 401) {
    signOutExpiredSession();
    return { ok: false, status: 401, data: null, expired: true };
  }
  return result;
}

function dataRequestMessage(action, result) {
  if (result.expired) {
    return "Your session expired. Sign in again to continue.";
  }
  if (result.status === 0) {
    return `We couldn't reach the service to ${action}. Check your connection and try again.`;
  }
  return `We couldn't ${action}. Your saved record may not be up to date; try again before continuing.`;
}

function authErrorMessage(status, isCreatingAccount, data = null) {
  if (status === 0) {
    return "We could not reach the sign-in service. Check your connection and try again.";
  }
  if (status === 429) {
    return "There have been too many attempts. Wait a moment, then try again.";
  }
  if (status >= 500) {
    return "Sign-in is temporarily unavailable. Try again in a moment.";
  }
  if (!isCreatingAccount) {
    return "Email or password is incorrect";
  }

  const serviceMessage = [data?.msg, data?.message, data?.error_description, data?.error]
    .filter((value) => typeof value === "string")
    .join(" ")
    .toLowerCase();
  if (/(already registered|already exists|user exists|duplicate|email.*registered)/.test(serviceMessage)) {
    return "An account with this email is already registered. Sign in instead.";
  }
  if (/(invalid email|email.*(invalid|malformed)|unable to validate email)/.test(serviceMessage)) {
    return "Enter a valid email address.";
  }
  if (/password/.test(serviceMessage) && /(weak|short|12|character|uppercase|lowercase|digit|number|symbol|contain|strength)/.test(serviceMessage)) {
    return "Password must be at least 12 characters and include an uppercase letter, a lowercase letter, a number, and a symbol.";
  }
  return "We could not create the account. Check the email and password requirements, then try again.";
}

function appendInlineMarkdown(parent, text) {
  const formattedParts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  for (const part of formattedParts) {
    if (part.startsWith("**") && part.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = part.slice(2, -2);
      parent.append(strong);
    } else if (part.startsWith("*") && part.endsWith("*")) {
      const emphasis = document.createElement("em");
      emphasis.textContent = part.slice(1, -1);
      parent.append(emphasis);
    } else if (part) {
      const text = document.createElement("span");
      text.textContent = part;
      parent.append(text);
    }
  }
}

function appendLegalMarkdown(container, markdown) {
  container.replaceChildren();
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    if (/^---+$/.test(line)) {
      container.append(document.createElement("hr"));
      index += 1;
      continue;
    }

    const headingMatch = /^(#{1,2})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const heading = document.createElement(headingMatch[1].length === 1 ? "h1" : "h2");
      appendInlineMarkdown(heading, headingMatch[2]);
      container.append(heading);
      index += 1;
      continue;
    }

    if (line.startsWith("> ")) {
      const quoteLines = [];
      while (index < lines.length && lines[index].trim().startsWith("> ")) {
        quoteLines.push(lines[index].trim().slice(2));
        index += 1;
      }
      const quote = document.createElement("blockquote");
      const paragraph = document.createElement("p");
      appendInlineMarkdown(paragraph, quoteLines.join(" "));
      quote.append(paragraph);
      container.append(quote);
      continue;
    }

    if (/^(?:- |\d+\. )/.test(line)) {
      const orderedList = /^\d+\. /.test(line);
      const list = document.createElement(orderedList ? "ol" : "ul");
      const itemMarker = orderedList ? /^\d+\. / : /^- /;
      while (index < lines.length && itemMarker.test(lines[index].trim())) {
        const itemLines = [lines[index].trim().replace(itemMarker, "")];
        index += 1;
        while (
          index < lines.length &&
          lines[index].trim() &&
          !/^(#{1,2}\s|> |---+$|- |\d+\. )/.test(lines[index].trim())
        ) {
          itemLines.push(lines[index].trim());
          index += 1;
        }
        const item = document.createElement("li");
        appendInlineMarkdown(item, itemLines.join(" "));
        list.append(item);
      }
      container.append(list);
      continue;
    }

    const paragraphLines = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,2}\s|> |---+$|- |\d+\. )/.test(lines[index].trim())
    ) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    const paragraph = document.createElement("p");
    appendInlineMarkdown(paragraph, paragraphLines.join(" "));
    container.append(paragraph);
  }
}

const legalDocuments = {
  privacy: { title: "Privacy Notice", path: "PRIVACY.md", element: "#privacy-document" },
  terms: { title: "Terms of Service", path: "TERMS.md", element: "#terms-document" },
};
let previousLegalScreen = "auth";

async function openLegalDocument(documentKey) {
  const documentDetails = legalDocuments[documentKey];
  if (!documentDetails) {
    return;
  }

  const appContent = document.querySelector("#app-content");
  const authGate = document.querySelector("#authentication-gate");
  if (!document.querySelector("#legal-view").hidden) {
    document.querySelectorAll(".legal-document").forEach((section) => {
      section.hidden = true;
    });
  } else {
    previousLegalScreen = appContent.hidden ? "auth" : "app";
    appContent.hidden = true;
    authGate.hidden = true;
  }

  const legalView = document.querySelector("#legal-view");
  const target = document.querySelector(documentDetails.element);
  legalView.hidden = false;
  document.querySelector("#legal-title").textContent = documentDetails.title;
  target.hidden = false;
  target.replaceChildren();

  try {
    const response = await fetch(documentDetails.path);
    if (!response.ok) {
      throw new Error("Document request failed");
    }
    const markdown = await response.text();
    appendLegalMarkdown(target, markdown);
  } catch (error) {
    console.error(`Could not load legal document ${documentDetails.path}:`, error);
    const message = document.createElement("p");
    message.textContent = "This document could not be loaded.";
    const link = document.createElement("a");
    link.href = documentDetails.path;
    link.textContent = `Open ${documentDetails.title} in the repository`;
    target.replaceChildren(message, link);
  }
}

function closeLegalDocument() {
  document.querySelector("#legal-view").hidden = true;
  if (previousLegalScreen === "app" && currentSession) {
    document.querySelector("#app-content").hidden = false;
  } else {
    document.querySelector("#authentication-gate").hidden = false;
  }
}

function resetAccountView() {
  savedReserveSetup = null;
  completedMonths = [];
  monthCompletionApplied = false;
  targetReserveCentavos = null;
  liquidCashCentavos = null;
  monthlyRentReceivedCentavos = null;
  monthlyCommittedCentavos = null;
  monthlyAvailableCentavos = null;
  monthlyReserveTopUpCentavos = null;
  monthlyInvestableCentavos = null;
  monthlySetAsideCentavos = null;
  simulatedContribution.amountCentavos = null;
  simulatedContribution.status = "pending";

  document.querySelector("#memory-record").hidden = true;
  document.querySelector("#reserve-size-step").hidden = false;
  document.querySelector("#reserve-size-result").hidden = true;
  document.querySelector("#reserve-locate-step").hidden = true;
  document.querySelector("#reserve-comparison").hidden = true;
  document.querySelector("#income-step").hidden = true;
  document.querySelector("#answers-step").hidden = true;
  document.querySelector(".allocation").hidden = true;
  document.querySelector("#execution-guide").hidden = true;
  document.querySelector("#monthly-decision").hidden = true;
  document.querySelector("#reserve-size-form").reset();
  document.querySelector("#repair-percentage").value = "7";
  document.querySelector("#reserve-locate-form").reset();
  document.querySelector("#income-form").reset();
  document.querySelector("#monthly-setaside-form").reset();
  document.querySelector("#answers-form").reset();
  document.querySelector("#contribution-form").reset();
  document.querySelector("#contribution-status").textContent = "Pending. No amount has been confirmed.";
  document.querySelector("#contribution-amount").disabled = false;
  document.querySelector("#contribution-form").querySelector("button[type='submit']").disabled = false;
}

function parseVacancyMonthsToTenths(value) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("Saved vacancy months are invalid.");
  }
  return BigInt(value);
}

function wholeNumberForJson(value, fieldName) {
  let wholeNumber;
  if (typeof value === "bigint") {
    wholeNumber = value;
  } else if (typeof value === "string" && /^\d+$/.test(value)) {
    wholeNumber = BigInt(value);
  } else if (typeof value === "number" && Number.isSafeInteger(value)) {
    wholeNumber = BigInt(value);
  } else {
    throw new RangeError(`${fieldName} must be a whole number.`);
  }

  const numericValue = Number(wholeNumber);
  if (!Number.isSafeInteger(numericValue)) {
    throw new RangeError(`${fieldName} is outside the supported whole-number range.`);
  }
  return Math.trunc(numericValue);
}

async function loadUserRecord() {
  const [setupResult, monthsResult] = await Promise.all([
    requestUserData("reserve_setup?select=units,monthly_rent_cents,annual_property_tax_cents,vacancy_months_tenths,repair_percent,reserve_target_cents,reserve_level_cents&limit=1"),
    requestUserData("months?select=month_number,recorded_on,rent_received_cents,committed_cents,applied_to_reserve_cents,transferred_cents&order=month_number.asc"),
  ]);
  if (!setupResult.ok) {
    return setupResult;
  }
  if (!monthsResult.ok) {
    return monthsResult;
  }
  if (!Array.isArray(setupResult.data) || !Array.isArray(monthsResult.data)) {
    return { ok: false, status: 200, data: null };
  }

  try {
    const setupRow = setupResult.data[0] || null;
    const monthRows = monthsResult.data;
    if (!setupRow && monthRows.length > 0) {
      return { ok: false, status: 200, data: null };
    }

    let restoredSetup = null;
    let restoredTargetCentavos = null;
    let restoredReserveLevelCentavos = null;
    if (setupRow) {
      const monthlyRentCentavos = BigInt(setupRow.monthly_rent_cents);
      const propertyTaxCentavos = BigInt(setupRow.annual_property_tax_cents);
      restoredTargetCentavos = BigInt(setupRow.reserve_target_cents);
      restoredReserveLevelCentavos = BigInt(setupRow.reserve_level_cents);
      const vacancyTenths = parseVacancyMonthsToTenths(setupRow.vacancy_months_tenths);
      restoredSetup = {
        unitCount: String(setupRow.units),
        monthlyRentCentavos: monthlyRentCentavos.toString(),
        propertyTaxCentavos: propertyTaxCentavos.toString(),
        vacancyTenths: vacancyTenths.toString(),
        repairPercentage: String(setupRow.repair_percent),
        targetReserveCentavos: restoredTargetCentavos.toString(),
      };
    }

    const restoredMonths = monthRows.map((row) => {
      const rentReceivedCentavos = BigInt(row.rent_received_cents);
      const committedCentavos = BigInt(row.committed_cents);
      const reserveTopUpCentavos = BigInt(row.applied_to_reserve_cents);
      const transferredCentavos = BigInt(row.transferred_cents);
      return {
        date: String(row.recorded_on),
        rentReceivedCentavos: rentReceivedCentavos.toString(),
        committedCentavos: committedCentavos.toString(),
        reserveTopUpCentavos: reserveTopUpCentavos.toString(),
        transferredCentavos: transferredCentavos.toString(),
      };
    });

    savedReserveSetup = restoredSetup;
    targetReserveCentavos = restoredTargetCentavos;
    liquidCashCentavos = restoredReserveLevelCentavos;
    completedMonths = restoredMonths;
    return { ok: true, status: 200, data: null };
  } catch (error) {
    console.error("Could not parse the Supabase reserve/month rows:", error);
    return { ok: false, status: 200, data: null };
  }
}

async function openAuthenticatedApp(session) {
  currentSession = session;
  resetAccountView();
  showAuthFeedback("Loading your saved record...", false);
  const result = await loadUserRecord();
  if (!result.ok) {
    if (!result.expired) {
      showAuthFeedback(dataRequestMessage("load your saved record", result));
    }
    document.querySelector("#auth-submit").disabled = false;
    return false;
  }

  document.querySelector("#authentication-gate").hidden = true;
  document.querySelector("#app-content").hidden = false;
  document.querySelector("#app-actions").hidden = false;
  setDataStatus("");
  if (savedReserveSetup) {
    document.querySelector("#reserve-size-step").hidden = true;
    document.querySelector("#reserve-locate-step").hidden = true;
    document.querySelector("#income-step").hidden = false;
    renderMemoryRecord();
  }
  return true;
}

async function restoreAuthSession() {
  const session = readAuthSession();
  if (!session) {
    return;
  }

  if (!Number.isFinite(session.expires_at) || session.expires_at > Date.now() + 60_000) {
    await openAuthenticatedApp(session);
    return;
  }

  const result = await requestSupabaseAuth("token?grant_type=refresh_token", {
    refresh_token: session.refresh_token,
  });
  const refreshedSession = result.ok ? getSessionFromResponse(result.data) : null;
  if (refreshedSession && saveAuthSession(refreshedSession)) {
    await openAuthenticatedApp(refreshedSession);
  } else if (result.status === 0) {
    showAuthFeedback(authErrorMessage(0, false));
  } else {
    try {
      localStorage.removeItem(authSessionKey);
    } catch (error) {
      // The sign-in gate remains available even when local storage is unavailable.
    }
    showAuthFeedback("Your session has expired. Sign in again.");
  }
}

function renderMemoryRecord() {
  const record = document.querySelector("#memory-record");
  const monthHistory = document.querySelector("#month-history");

  if (!savedReserveSetup || liquidCashCentavos === null || targetReserveCentavos === null) {
    record.hidden = true;
    return;
  }

  record.hidden = false;
  document.querySelector("#months-completed").textContent = String(completedMonths.length);

  let totalTransferredCentavos = 0n;
  for (const month of completedMonths) {
    totalTransferredCentavos += BigInt(month.transferredCentavos);
  }
  document.querySelector("#total-transferred").textContent = formatCentavosAsMXN(totalTransferredCentavos);
  document.querySelector("#reserve-today").textContent = formatCentavosAsMXN(liquidCashCentavos);
  document.querySelector("#reserve-target").textContent = formatCentavosAsMXN(targetReserveCentavos);

  const reserveStatus = document.querySelector("#reserve-record-status");
  if (liquidCashCentavos === 0n) {
    reserveStatus.textContent = "Your reserve is exhausted";
  } else if (liquidCashCentavos < targetReserveCentavos) {
    reserveStatus.textContent = `Reserve shortfall: ${formatCentavosAsMXN(targetReserveCentavos - liquidCashCentavos)}`;
  } else {
    reserveStatus.textContent = `Reserve at or above target`;
  }

  monthHistory.replaceChildren();
  completedMonths.forEach((month, index) => {
    const article = document.createElement("article");
    article.className = "month-history-item";

    const heading = document.createElement("h3");
    heading.textContent = `Month ${index + 1}`;

    const date = document.createElement("p");
    date.className = "month-history-date";
    date.textContent = month.date;

    const details = document.createElement("p");
    details.textContent = `Rent: ${formatCentavosAsMXN(BigInt(month.rentReceivedCentavos))} · Committed: ${formatCentavosAsMXN(BigInt(month.committedCentavos))} · Reserve: ${formatCentavosAsMXN(BigInt(month.reserveTopUpCentavos))} · Transferred: ${formatCentavosAsMXN(BigInt(month.transferredCentavos))}`;

    article.append(heading, date, details);
    monthHistory.append(article);
  });
}

function setDataStatus(message) {
  const status = document.querySelector("#storage-status");
  status.textContent = message;
  status.hidden = message.length === 0;
}

window.addEventListener("load", () => {
  const authForm = document.querySelector("#auth-form");
  const authEmail = document.querySelector("#auth-email");
  const authPassword = document.querySelector("#auth-password");
  const authSubmit = document.querySelector("#auth-submit");
  const consentCheckbox = document.querySelector("#auth-consent-checkbox");
  consentCheckbox.required = creatingAccount;
  consentCheckbox.disabled = !creatingAccount;

  document.querySelector("#auth-mode-toggle").addEventListener("click", () => {
    creatingAccount = !creatingAccount;
    document.querySelector("#auth-title").textContent = creatingAccount ? "Create your account" : "Sign in";
    authSubmit.textContent = creatingAccount ? "Create account" : "Sign in";
    document.querySelector("#auth-mode-toggle").textContent = creatingAccount ? "Sign in instead" : "Create account";
    authPassword.autocomplete = creatingAccount ? "new-password" : "current-password";
    document.querySelector("#password-guidance").hidden = !creatingAccount;
    document.querySelector("#auth-consent").hidden = !creatingAccount;
    consentCheckbox.required = creatingAccount;
    consentCheckbox.disabled = !creatingAccount;
    consentCheckbox.checked = false;
    showAuthFeedback("", false);
  });

  document.querySelectorAll("[data-legal]").forEach((link) => {
    link.addEventListener("click", () => openLegalDocument(link.dataset.legal));
  });
  document.querySelector("#legal-back").addEventListener("click", closeLegalDocument);

  authForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showAuthFeedback("", false);
    if (creatingAccount && !document.querySelector("#auth-consent-checkbox").checked) {
      showAuthFeedback("Please read and accept the Privacy Notice and Terms of Service before creating an account.");
      return;
    }
    authSubmit.disabled = true;

    const endpoint = creatingAccount ? "signup" : "token?grant_type=password";
    const result = await requestSupabaseAuth(endpoint, {
      email: authEmail.value.trim(),
      password: authPassword.value,
    });

    if (!result.ok) {
      showAuthFeedback(authErrorMessage(result.status, creatingAccount, result.data));
      authSubmit.disabled = false;
      return;
    }

    const session = getSessionFromResponse(result.data);
    if (!session) {
      showAuthFeedback("Your account was created. Check your email to confirm it, then sign in.", false);
      authSubmit.disabled = false;
      return;
    }

    if (!saveAuthSession(session)) {
      showAuthFeedback("This browser could not remember your sign-in. Enable local storage and try again.");
      authSubmit.disabled = false;
      return;
    }
    await openAuthenticatedApp(session);
  });

  document.querySelector("#sign-out").addEventListener("click", async () => {
    const result = await requestSupabaseAuth("logout", null, currentSession.access_token);
    try {
      localStorage.removeItem(authSessionKey);
    } catch (error) {
      // Keep the app hidden and return to the sign-in gate even if storage cleanup fails.
    }
    currentSession = null;
    resetAccountView();
    document.querySelector("#app-content").hidden = true;
    document.querySelector("#app-actions").hidden = true;
    document.querySelector("#authentication-gate").hidden = false;
    authPassword.value = "";
    if (!result.ok) {
      showAuthFeedback("You were signed out on this device, but Supabase could not confirm it. Sign in again when ready.");
    } else {
      showAuthFeedback("", false);
    }
    authEmail.focus();
  });

  restoreAuthSession();

  document.querySelector("#start-over").addEventListener("click", async () => {
    const userFilter = `user_id=eq.${encodeURIComponent(currentSession.user.id)}`;
    const monthsResult = await requestUserData(`months?${userFilter}`, {
      method: "DELETE",
      prefer: "return=minimal",
    });
    if (!monthsResult.ok) {
      setDataStatus(dataRequestMessage("clear your saved months", monthsResult));
      return;
    }

    const setupResult = await requestUserData(`reserve_setup?${userFilter}`, {
      method: "DELETE",
      prefer: "return=minimal",
    });
    if (!setupResult.ok) {
      document.querySelector("#app-content").hidden = true;
      document.querySelector("#app-actions").hidden = true;
      document.querySelector("#authentication-gate").hidden = false;
      showAuthFeedback("We couldn't finish clearing your saved record. Sign in again to reload your data.");
      return;
    }

    resetAccountView();
    setDataStatus("");
    document.querySelector("#reserve-size-title").focus();
  });
});