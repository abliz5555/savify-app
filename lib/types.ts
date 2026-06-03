export type Transaction = {
  id: string;
  userId: string;
  type: "income" | "expense" | "savings";
  description: string;
  amount: number;
  category: string;
  createdAt: string;
};

export type LoanPayment = {
  id: string;
  loanId: string;
  userId: string;
  amount: number;
  note: string | null;
  paidAt: string;
};

export type Loan = {
  id: string;
  userId: string;
  lenderName: string;
  description: string;
  totalAmount: number;
  dueDate: string | null;
  createdAt: string;
  payments?: LoanPayment[];
};

export type RecurringExpense = {
  id: string;
  userId: string;
  name: string;
  amount: number;
  category: string;
  dueDay: number;
  active: boolean;
  createdAt: string;
  frequency: string;
  notes: string | null;
  nextDueDate: string | null;
};

export type BudgetGoal = {
  id: string;
  userId: string;
  name: string;
  category: string;
  monthlyLimit: number;
  createdAt: string;
};

export type SavingsGoal = {
  id: string;
  userId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  createdAt: string;
};

export type AggregateData = {
  transactions: Transaction[];
  loans: Loan[];
  recurring: RecurringExpense[];
  budgetGoals: BudgetGoal[];
  savingsGoals: SavingsGoal[];
};
