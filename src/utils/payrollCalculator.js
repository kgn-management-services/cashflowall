// src/utils/payrollCalculator.js

export const parseNum = (val) => {
  if (val === null || val === undefined || val === "") return 0;
  const parsed = parseFloat(String(val).replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

export const round2 = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  // Use sign-preserving magnitude rounding so negative half-cents round symmetrically
  return (
    Math.sign(n) * (Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100)
  );
};

export const toCents = (val) => Math.round(parseNum(val) * 100);

export const calculatePayrollTotals = (formData = {}) => {
  const payType = String(formData.pay_type || "").toLowerCase();
  const isPayrate = payType === "payrate";
  const isSalaried = payType === "salaried";
  const isNewlyJoined = formData.employee_stats === "newlyjoined";

  const payRate = parseNum(formData.pay_rate);
  const payRateHike = parseNum(formData.pay_rate_hike);
  const salary = parseNum(formData.salary);
  const salaryHike = parseNum(formData.salary_hike);

  const wd1 = parseNum(formData.working_days_1);
  const hw1 = parseNum(formData.hours_worked_1);
  const wd2 = parseNum(formData.working_days_2);
  const hw2 = parseNum(formData.hours_worked_2);
  const hoursAdjusted = parseNum(formData.hours_adjusted);
  const daysAdjusted = parseNum(formData.days_adjusted);

  const totalDaysToWork = parseNum(formData.total_days_to_work);
  const loansAdvances = parseNum(formData.loans_advances);
  const reimbursements = parseNum(formData.reimbursements);

  let total_days_worked = 0;
  let total_hours = 0;
  let gross_pay = 0;
  let lop_count = 0;
  let credits = 0;
  let deductions = 0;
  let net_pay = 0;
  let net_final_pay = 0;

  if (isPayrate) {
    const activeRate = payRateHike > 0 ? payRateHike : payRate;

    total_days_worked = round2(wd1 + wd2);
    total_hours = round2(hw1 + hw2 + hoursAdjusted);
    gross_pay = round2(total_hours * activeRate);
    net_pay = round2(gross_pay + reimbursements - loansAdvances);
    net_final_pay = net_pay;
  } else if (isSalaried) {
    const activeSalary = salaryHike > 0 ? salaryHike : salary;
    // Newly joined salaried staff use a flat 4-week divisor instead of the 4.33 monthly average
    const divisor = isNewlyJoined ? 4.0 : 4.33;

    total_days_worked = round2(wd1 + wd2 + daysAdjusted);
    total_hours = round2(hw1 + hw2);
    gross_pay = round2(activeSalary / 2);

    // Read LOP directly so manual overrides in the form are preserved
    lop_count = parseNum(formData.lop_count);

    const dailyRate =
      totalDaysToWork > 0 ? activeSalary / divisor / totalDaysToWork : 0;

    // Positive LOP = extra days worked (credits); negative LOP = missed days (deductions)
    if (lop_count > 0) {
      credits = round2(dailyRate * lop_count);
    } else if (lop_count < 0) {
      deductions = round2(dailyRate * Math.abs(lop_count));
    }

    net_pay = round2(
      gross_pay + credits + reimbursements - (deductions + loansAdvances),
    );
    net_final_pay = net_pay;
  }

  return {
    total_days_worked,
    total_hours,
    gross_pay,
    lop_count,
    credits,
    deductions,
    net_pay,
    net_final_pay,
  };
};
