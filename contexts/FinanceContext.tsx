import { useAuth } from "@clerk/clerk-expo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseClient } from "@/lib/supabase";
import type {
  AggregateData, BudgetGoal, Loan, LoanPayment,
  RecurringExpense, SavingsGoal, Transaction,
} from "@/lib/types";

export const FINANCE_KEY = ["finance-data"];

export function userFinanceKey(userId: string | null | undefined): string[] {
  return ["finance-data", userId ?? "__anonymous__"];
}

// ── Supabase row shapes (snake_case) ─────────────────────────────────────────

type TxRow = { id: string; user_id: string; type: string; description: string; amount: number; category: string; created_at: string };
type LoanRow = { id: string; user_id: string; lender_name: string; description: string; total_amount: number; due_date: string | null; created_at: string };
type PayRow = { id: string; loan_id: string; user_id: string; amount: number; note: string | null; paid_at: string };
type RecRow = { id: string; user_id: string; name: string; amount: number; category: string; due_day: number; active: boolean; frequency: string; notes: string | null; next_due_date: string | null; created_at: string };
type BudRow = { id: string; user_id: string; name: string; category: string; monthly_limit: number; created_at: string };
type SavRow = { id: string; user_id: string; name: string; emoji?: string | null; target_amount: number; current_amount: number; target_date: string | null; created_at: string };

// ── Mappers (snake_case → camelCase) ─────────────────────────────────────────

const mapTx = (r: TxRow): Transaction => ({
  id: r.id, userId: r.user_id, type: r.type as Transaction["type"],
  description: r.description, amount: Number(r.amount), category: r.category, createdAt: r.created_at,
});
const mapLoan = (r: LoanRow): Loan => ({
  id: r.id, userId: r.user_id, lenderName: r.lender_name, description: r.description,
  totalAmount: Number(r.total_amount), dueDate: r.due_date, createdAt: r.created_at,
});
const mapPay = (r: PayRow): LoanPayment => ({
  id: r.id, loanId: r.loan_id, userId: r.user_id,
  amount: Number(r.amount), note: r.note, paidAt: r.paid_at,
});
const mapRec = (r: RecRow): RecurringExpense => ({
  id: r.id, userId: r.user_id, name: r.name, amount: Number(r.amount), category: r.category,
  dueDay: r.due_day, active: r.active, frequency: r.frequency,
  notes: r.notes, nextDueDate: r.next_due_date, createdAt: r.created_at,
});
const mapBud = (r: BudRow): BudgetGoal => ({
  id: r.id, userId: r.user_id, name: r.name, category: r.category,
  monthlyLimit: Number(r.monthly_limit), createdAt: r.created_at,
});
const mapSav = (r: SavRow): SavingsGoal => ({
  id: r.id, userId: r.user_id, name: r.name,
  targetAmount: Number(r.target_amount), currentAmount: Number(r.current_amount),
  targetDate: r.target_date, createdAt: r.created_at,
});

// ── Shared helpers ────────────────────────────────────────────────────────────

function useInvalidate() {
  const qc = useQueryClient();
  const { userId } = useAuth();
  return () => qc.invalidateQueries({ queryKey: userFinanceKey(userId) });
}

function useSb() {
  return () => Promise.resolve(getSupabaseClient());
}

function sbErr(label: string, msg?: string): Error {
  return new Error(msg ? `${label}: ${msg}` : label);
}

function calculateNextDueDate(frequency: string, currentDate: string): string {
  const d = new Date(currentDate);
  switch (frequency) {
    case "daily":  d.setDate(d.getDate() + 1); break;
    case "weekly": d.setDate(d.getDate() + 7); break;
    case "yearly": d.setFullYear(d.getFullYear() + 1); break;
    default:       d.setMonth(d.getMonth() + 1); break;
  }
  return d.toISOString().split("T")[0];
}

// ── Read ──────────────────────────────────────────────────────────────────────

export function useFinanceData() {
  const { isSignedIn, userId } = useAuth();
  return useQuery({
    queryKey: userFinanceKey(userId),
    queryFn: async (): Promise<AggregateData> => {
      const sb = getSupabaseClient();
      const uid = userId!;

      const [txRes, loanRes, payRes, recRes, budRes, savRes] = await Promise.all([
        sb.from("transactions").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
        sb.from("loans").select("*").eq("user_id", uid),
        sb.from("loan_payments").select("*").eq("user_id", uid),
        sb.from("recurring_expenses").select("*").eq("user_id", uid),
        sb.from("budget_goals").select("*").eq("user_id", uid),
        sb.from("savings_goals").select("*").eq("user_id", uid),
      ]);

      if (txRes.error)   throw sbErr("transactions", txRes.error.message);
      if (loanRes.error) throw sbErr("loans", loanRes.error.message);
      if (payRes.error)  throw sbErr("loan_payments", payRes.error.message);
      if (recRes.error)  throw sbErr("recurring_expenses", recRes.error.message);
      if (budRes.error)  throw sbErr("budget_goals", budRes.error.message);
      if (savRes.error)  throw sbErr("savings_goals", savRes.error.message);

      const payments = (payRes.data ?? []) as PayRow[];
      const transactions = (txRes.data ?? [] as TxRow[]).map(mapTx);
      const loans = (loanRes.data ?? [] as LoanRow[]).map(r => ({
        ...mapLoan(r as LoanRow),
        payments: payments.filter(p => p.loan_id === r.id).map(mapPay),
      }));
      const recurring    = (recRes.data ?? [] as RecRow[]).map(r => mapRec(r as RecRow));
      const budgetGoals  = (budRes.data ?? [] as BudRow[]).map(r => mapBud(r as BudRow));
      const savingsGoals = (savRes.data ?? [] as SavRow[]).map(r => mapSav(r as SavRow));

      return { transactions, loans, recurring, budgetGoals, savingsGoals };
    },
    enabled: !!isSignedIn && !!userId,
    retry: 1,
    staleTime: 30_000,
  });
}

// ── Transactions ──────────────────────────────────────────────────────────────

export function useAddTransaction() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (data: Omit<Transaction, "id" | "userId" | "createdAt">) => {
      const sb = await getSb();
      const { error } = await sb.from("transactions").insert({
        user_id: userId, type: data.type, description: data.description,
        amount: data.amount, category: data.category,
      });
      if (error) throw sbErr("addTransaction", error.message);
    },
    onSuccess: inv,
  });
}

export function useDeleteTransaction() {
  const getSb = useSb();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = await getSb();
      const { error } = await sb.from("transactions").delete().eq("id", id);
      if (error) throw sbErr("deleteTransaction", error.message);
    },
    onSuccess: inv,
  });
}

// ── Loans ─────────────────────────────────────────────────────────────────────

export function useAddLoan() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (data: Omit<Loan, "id" | "userId" | "createdAt">): Promise<{ id: string }> => {
      const sb = await getSb();
      const { data: row, error } = await sb.from("loans").insert({
        user_id: userId, lender_name: data.lenderName, description: data.description,
        total_amount: data.totalAmount, due_date: data.dueDate ?? null,
      }).select("id").single();
      if (error || !row) throw sbErr("addLoan", error?.message);
      return { id: row.id as string };
    },
    onSuccess: inv,
  });
}

export function useDeleteLoan() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = await getSb();
      await sb.from("loan_payments").delete().eq("loan_id", id).eq("user_id", userId!);
      const { error } = await sb.from("loans").delete().eq("id", id);
      if (error) throw sbErr("deleteLoan", error.message);
    },
    onSuccess: inv,
  });
}

export function useAddLoanPayment() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ loanId, amount, note }: { loanId: string; amount: number; note?: string | null }) => {
      const sb = await getSb();
      const { error } = await sb.from("loan_payments").insert({
        loan_id: loanId, user_id: userId, amount, note: note ?? null,
      });
      if (error) throw sbErr("addLoanPayment", error.message);
    },
    onSuccess: inv,
  });
}

// ── Savings goals ─────────────────────────────────────────────────────────────

export function useAddSavingsGoal() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (data: Omit<SavingsGoal, "id" | "userId" | "createdAt" | "currentAmount">) => {
      const sb = await getSb();
      const { error } = await sb.from("savings_goals").insert({
        user_id: userId, name: data.name,
        target_amount: data.targetAmount, current_amount: 0, target_date: data.targetDate ?? null,
      });
      if (error) throw sbErr("addSavingsGoal", error.message);
    },
    onSuccess: inv,
  });
}

export function useDeleteSavingsGoal() {
  const getSb = useSb();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = await getSb();
      const { error } = await sb.from("savings_goals").delete().eq("id", id);
      if (error) throw sbErr("deleteSavingsGoal", error.message);
    },
    onSuccess: inv,
  });
}

export function useContributeSavingsGoal() {
  const getSb = useSb();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, amount }: { id: string; amount: number }) => {
      const sb = await getSb();
      const { data: row, error: fetchErr } = await sb
        .from("savings_goals").select("current_amount").eq("id", id).single();
      if (fetchErr || !row) throw sbErr("contributeSavingsGoal", fetchErr?.message ?? "Not found");
      const newAmount = Number(row.current_amount) + amount;
      const { error } = await sb.from("savings_goals").update({ current_amount: newAmount }).eq("id", id);
      if (error) throw sbErr("contributeSavingsGoal", error.message);
    },
    onSuccess: inv,
  });
}

// ── Budget goals ──────────────────────────────────────────────────────────────

export function useAddBudgetGoal() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (data: Omit<BudgetGoal, "id" | "userId" | "createdAt">) => {
      const sb = await getSb();
      const { error } = await sb.from("budget_goals").insert({
        user_id: userId, name: data.name ?? data.category,
        category: data.category, monthly_limit: data.monthlyLimit,
      });
      if (error) throw sbErr("addBudgetGoal", error.message);
    },
    onSuccess: inv,
  });
}

export function useUpdateBudgetGoal() {
  const getSb = useSb();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, monthlyLimit }: { id: string; monthlyLimit: number }) => {
      const sb = await getSb();
      const { error } = await sb.from("budget_goals").update({ monthly_limit: monthlyLimit }).eq("id", id);
      if (error) throw sbErr("updateBudgetGoal", error.message);
    },
    onSuccess: inv,
  });
}

export function useDeleteBudgetGoal() {
  const getSb = useSb();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = await getSb();
      const { error } = await sb.from("budget_goals").delete().eq("id", id);
      if (error) throw sbErr("deleteBudgetGoal", error.message);
    },
    onSuccess: inv,
  });
}

// ── Recurring expenses ────────────────────────────────────────────────────────

export function useAddRecurring() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (data: {
      name: string; amount: number; category: string; dueDay: number;
      active: boolean; frequency?: string; notes?: string | null; nextDueDate?: string | null;
    }) => {
      const sb = await getSb();
      const { error } = await sb.from("recurring_expenses").insert({
        user_id: userId, name: data.name, amount: data.amount, category: data.category,
        due_day: data.dueDay, active: data.active ?? true,
        frequency: data.frequency ?? "monthly",
        notes: data.notes ?? null, next_due_date: data.nextDueDate ?? null,
      });
      if (error) throw sbErr("addRecurring", error.message);
    },
    onSuccess: inv,
  });
}

export function useToggleRecurring() {
  const getSb = useSb();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = await getSb();
      const { data: row, error: fetchErr } = await sb
        .from("recurring_expenses").select("active").eq("id", id).single();
      if (fetchErr || !row) throw sbErr("toggleRecurring", fetchErr?.message ?? "Not found");
      const { error } = await sb.from("recurring_expenses").update({ active: !row.active }).eq("id", id);
      if (error) throw sbErr("toggleRecurring", error.message);
    },
    onSuccess: inv,
  });
}

export function useDeleteRecurring() {
  const getSb = useSb();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = await getSb();
      const { error } = await sb.from("recurring_expenses").delete().eq("id", id);
      if (error) throw sbErr("deleteRecurring", error.message);
    },
    onSuccess: inv,
  });
}

export function usePayRecurring() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const sb = await getSb();

      const { data: rec, error: recErr } = await sb
        .from("recurring_expenses").select("*").eq("id", id).single();
      if (recErr || !rec) throw sbErr("payRecurring", recErr?.message ?? "Not found");

      const { data: tx, error: txErr } = await sb.from("transactions").insert({
        user_id: userId, type: "expense", description: rec.name,
        amount: rec.amount, category: rec.category,
      }).select().single();
      if (txErr || !tx) throw sbErr("payRecurring", txErr?.message ?? "Insert failed");

      const nextDueDate = calculateNextDueDate(
        rec.frequency ?? "monthly",
        rec.next_due_date ?? new Date().toISOString().split("T")[0],
      );
      const { error: updErr } = await sb
        .from("recurring_expenses").update({ next_due_date: nextDueDate }).eq("id", id);
      if (updErr) throw sbErr("payRecurring", updErr.message);

      return { transaction: mapTx(tx as TxRow), nextDueDate };
    },
    onSuccess: inv,
  });
}

// ── Generate Test Data ────────────────────────────────────────────────────────

const TEST_SEED: Partial<AggregateData> = (() => {
  const today = new Date();
  const d = (monthsBack: number, day: number) => {
    const dt = new Date(today.getFullYear(), today.getMonth() - monthsBack, day);
    return dt.toISOString();
  };
  const transactions: Omit<Transaction, "id" | "userId">[] = [
    { type: "income",  description: "Monthly Salary",       amount: 12000, category: "Salary",         createdAt: d(2, 1)  },
    { type: "income",  description: "Monthly Salary",       amount: 12000, category: "Salary",         createdAt: d(1, 1)  },
    { type: "income",  description: "Monthly Salary",       amount: 12000, category: "Salary",         createdAt: d(0, 1)  },
    { type: "income",  description: "Freelance Project",    amount: 2500,  category: "Freelance",      createdAt: d(2, 15) },
    { type: "income",  description: "Freelance Design Work",amount: 1800,  category: "Freelance",      createdAt: d(1, 20) },
    { type: "expense", description: "Supermarket Groceries",amount: 620,   category: "Food & Dining",  createdAt: d(2, 5)  },
    { type: "expense", description: "Restaurant Dinner",    amount: 180,   category: "Food & Dining",  createdAt: d(2, 10) },
    { type: "expense", description: "Lunch at Cafe",        amount: 95,    category: "Food & Dining",  createdAt: d(2, 18) },
    { type: "expense", description: "Supermarket Groceries",amount: 580,   category: "Food & Dining",  createdAt: d(1, 4)  },
    { type: "expense", description: "Coffee & Snacks",      amount: 145,   category: "Food & Dining",  createdAt: d(1, 12) },
    { type: "expense", description: "Dinner Out",           amount: 220,   category: "Food & Dining",  createdAt: d(1, 22) },
    { type: "expense", description: "Groceries",            amount: 540,   category: "Food & Dining",  createdAt: d(0, 3)  },
    { type: "expense", description: "Uber Rides",           amount: 210,   category: "Transportation", createdAt: d(2, 8)  },
    { type: "expense", description: "Petrol",               amount: 180,   category: "Transportation", createdAt: d(2, 20) },
    { type: "expense", description: "Petrol + Car Wash",    amount: 200,   category: "Transportation", createdAt: d(1, 6)  },
    { type: "expense", description: "Uber Rides",           amount: 175,   category: "Transportation", createdAt: d(1, 17) },
    { type: "expense", description: "Petrol",               amount: 185,   category: "Transportation", createdAt: d(0, 7)  },
    { type: "expense", description: "Electricity Bill",     amount: 340,   category: "Utilities",      createdAt: d(2, 12) },
    { type: "expense", description: "Water & AC Bill",      amount: 280,   category: "Utilities",      createdAt: d(1, 11) },
    { type: "expense", description: "Internet + Phone",     amount: 249,   category: "Utilities",      createdAt: d(0, 10) },
    { type: "expense", description: "Netflix + Streaming",  amount: 89,    category: "Entertainment",  createdAt: d(2, 3)  },
    { type: "expense", description: "Cinema & Tickets",     amount: 145,   category: "Entertainment",  createdAt: d(2, 22) },
    { type: "expense", description: "Gaming & Apps",        amount: 78,    category: "Entertainment",  createdAt: d(1, 9)  },
    { type: "expense", description: "Gym Membership",       amount: 299,   category: "Healthcare",     createdAt: d(2, 2)  },
    { type: "expense", description: "Pharmacy",             amount: 85,    category: "Healthcare",     createdAt: d(1, 16) },
    { type: "expense", description: "Gym Membership",       amount: 299,   category: "Healthcare",     createdAt: d(1, 2)  },
    { type: "expense", description: "Clothes Shopping",     amount: 450,   category: "Shopping",       createdAt: d(2, 14) },
    { type: "expense", description: "Home Accessories",     amount: 320,   category: "Shopping",       createdAt: d(1, 25) },
    { type: "expense", description: "Online Shopping",      amount: 265,   category: "Shopping",       createdAt: d(0, 5)  },
    { type: "expense", description: "Weekend Trip Hotel",   amount: 780,   category: "Travel",         createdAt: d(1, 28) },
  ];
  const savingsGoals: Omit<SavingsGoal, "id" | "userId">[] = [
    { name: "Emergency Fund 🛡️",  targetAmount: 30000, currentAmount: 8500,  targetDate: null,                                          createdAt: d(2, 1) },
    { name: "Vacation ✈️",        targetAmount: 10000, currentAmount: 3200,  targetDate: new Date(today.getFullYear(), today.getMonth() + 6, 1).toISOString().split("T")[0] + "T00:00:00.000Z", createdAt: d(1, 1) },
    { name: "New MacBook 💻",     targetAmount: 6000,  currentAmount: 1500,  targetDate: new Date(today.getFullYear(), today.getMonth() + 3, 1).toISOString().split("T")[0] + "T00:00:00.000Z", createdAt: d(0, 5) },
  ];
  const budgetGoals: Omit<BudgetGoal, "id" | "userId">[] = [
    { name: "Food & Dining",   category: "Food & Dining",   monthlyLimit: 1200, createdAt: d(2, 1) },
    { name: "Transportation",  category: "Transportation",  monthlyLimit: 600,  createdAt: d(2, 1) },
    { name: "Entertainment",   category: "Entertainment",   monthlyLimit: 400,  createdAt: d(2, 1) },
    { name: "Shopping",        category: "Shopping",        monthlyLimit: 800,  createdAt: d(2, 1) },
  ];
  const recurring: Omit<RecurringExpense, "id" | "userId">[] = [
    { name: "Netflix",         amount: 54,   category: "Entertainment", dueDay: 3,  active: true, frequency: "monthly", notes: null, nextDueDate: null, createdAt: d(2, 1) },
    { name: "Gym Membership",  amount: 299,  category: "Healthcare",    dueDay: 2,  active: true, frequency: "monthly", notes: null, nextDueDate: null, createdAt: d(2, 1) },
    { name: "Phone Bill",      amount: 149,  category: "Utilities",     dueDay: 10, active: true, frequency: "monthly", notes: null, nextDueDate: null, createdAt: d(2, 1) },
    { name: "Internet (Home)", amount: 199,  category: "Utilities",     dueDay: 15, active: true, frequency: "monthly", notes: null, nextDueDate: null, createdAt: d(2, 1) },
    { name: "Spotify",         amount: 29,   category: "Entertainment", dueDay: 5,  active: true, frequency: "monthly", notes: null, nextDueDate: null, createdAt: d(2, 1) },
  ];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const loans: any[] = [
    {
      lenderName: "Abu Dhabi Islamic Bank", description: "Car Finance",
      totalAmount: 55000, dueDate: new Date(today.getFullYear() + 3, today.getMonth(), 1).toISOString().split("T")[0] + "T00:00:00.000Z",
      createdAt: d(2, 1),
      payments: [
        { amount: 1100, note: "Monthly instalment", paidAt: d(2, 5) },
        { amount: 1100, note: "Monthly instalment", paidAt: d(1, 5) },
        { amount: 1100, note: "Monthly instalment", paidAt: d(0, 5) },
      ],
    },
  ];
  return { transactions: transactions as Transaction[], savingsGoals: savingsGoals as SavingsGoal[], budgetGoals: budgetGoals as BudgetGoal[], recurring: recurring as RecurringExpense[], loans };
})();

export function useGenerateTestData() {
  const importData = useImportData();
  return {
    ...importData,
    mutateAsync: () => importData.mutateAsync(TEST_SEED),
  };
}

// ── Bulk operations ───────────────────────────────────────────────────────────

async function deleteAllUserData(sb: ReturnType<typeof getSupabaseClient>, uid: string) {
  await Promise.all([
    sb.from("loan_payments").delete().eq("user_id", uid),
    sb.from("budget_goals").delete().eq("user_id", uid),
    sb.from("savings_goals").delete().eq("user_id", uid),
    sb.from("recurring_expenses").delete().eq("user_id", uid),
  ]);
  await sb.from("loans").delete().eq("user_id", uid);
  await sb.from("transactions").delete().eq("user_id", uid);
}

export function useResetData() {
  const getSb = useSb();
  const { userId } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const sb = await getSb();
      await deleteAllUserData(sb, userId!);
    },
    onSuccess: () => qc.resetQueries({ queryKey: userFinanceKey(userId) }),
  });
}

export function useImportData() {
  const getSb = useSb();
  const { userId } = useAuth();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (data: Partial<AggregateData>) => {
      const sb = await getSb();
      const uid = userId!;

      await deleteAllUserData(sb, uid);

      if (data.transactions?.length) {
        const { error } = await sb.from("transactions").insert(
          data.transactions.map(t => ({
            user_id: uid, type: t.type, description: t.description,
            amount: t.amount, category: t.category,
            created_at: t.createdAt ?? new Date().toISOString(),
          })),
        );
        if (error) throw sbErr("importTransactions", error.message);
      }

      for (const loan of data.loans ?? []) {
        const { data: loanRow, error: loanErr } = await sb.from("loans").insert({
          user_id: uid, lender_name: loan.lenderName, description: loan.description,
          total_amount: loan.totalAmount, due_date: loan.dueDate ?? null,
          created_at: loan.createdAt ?? new Date().toISOString(),
        }).select().single();
        if (loanErr || !loanRow) throw sbErr("importLoans", loanErr?.message ?? "Insert failed");

        if (loan.payments?.length) {
          const { error: payErr } = await sb.from("loan_payments").insert(
            loan.payments.map(p => ({
              loan_id: loanRow.id, user_id: uid, amount: p.amount,
              note: p.note ?? null, paid_at: p.paidAt ?? new Date().toISOString(),
            })),
          );
          if (payErr) throw sbErr("importLoanPayments", payErr.message);
        }
      }

      if (data.budgetGoals?.length) {
        const { error } = await sb.from("budget_goals").insert(
          data.budgetGoals.map(g => ({
            user_id: uid, name: g.name ?? g.category, category: g.category,
            monthly_limit: g.monthlyLimit,
          })),
        );
        if (error) throw sbErr("importBudgetGoals", error.message);
      }

      if (data.savingsGoals?.length) {
        const { error } = await sb.from("savings_goals").insert(
          data.savingsGoals.map(g => ({
            user_id: uid, name: g.name, target_amount: g.targetAmount,
            current_amount: g.currentAmount ?? 0, target_date: g.targetDate ?? null,
          })),
        );
        if (error) throw sbErr("importSavingsGoals", error.message);
      }

      if (data.recurring?.length) {
        const { error } = await sb.from("recurring_expenses").insert(
          data.recurring.map(r => ({
            user_id: uid, name: r.name, amount: r.amount, category: r.category,
            due_day: r.dueDay, active: r.active ?? true,
            frequency: r.frequency ?? "monthly",
            notes: r.notes ?? null, next_due_date: r.nextDueDate ?? null,
          })),
        );
        if (error) throw sbErr("importRecurring", error.message);
      }
    },
    onSuccess: inv,
  });
}
