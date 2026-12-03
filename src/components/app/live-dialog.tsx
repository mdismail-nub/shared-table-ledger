import { useEffect, useState } from "react";
import { Plus, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useSave, db, today, useMonth, monthLabel } from "@/lib/data";
import { useWorkspace } from "@/lib/workspace";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

function defaultDateForMonth(month: string): string {
  const current = today();
  if (current.startsWith(month)) return current;
  return /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : current;
}

export function LiveDialog({ kind }: { kind: "member" | "expense" | "payment" }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"meal" | "household">("meal");
  const w = useWorkspace();
  const { setMonth } = useMonth();
  const [date, setDate] = useState(() => defaultDateForMonth(w.month));

  useEffect(() => {
    setDate(defaultDateForMonth(w.month));
  }, [w.month]);

  const handleOpenChange = (isOpen: boolean) => {
    setOpen(isOpen);
    if (isOpen) {
      setDate(defaultDateForMonth(w.month));
    }
  };

  const save = useSave(async (f: FormData) => {
    const val = (k: string) => String(f.get(k) ?? "").trim();

    if (kind === "member") {
      const name = val("name");
      if (name.length < 1 || name.length > 80)
        throw new Error("Member name must be between 1 and 80 characters.");
      return await db.from("mess_members").insert({
        name,
        phone: val("phone").slice(0, 30),
        room: val("room").slice(0, 30),
      });
    }

    if (kind === "expense") {
      const date = val("date");
      const category = val("category");
      const amount = Number(val("amount"));
      if (!date) throw new Error("Please select a valid date.");
      if (!category) throw new Error("Please select an expense category.");
      if (isNaN(amount) || amount <= 0 || amount >= 10000000) {
        throw new Error("Please enter a valid amount between ৳0.01 and ৳9,999,999.");
      }
      return await db.from("mess_expenses").insert({
        date,
        type,
        category: category.slice(0, 60),
        description: val("description").slice(0, 300),
        amount,
        method: val("method") || "Cash",
      });
    }

    const member_id = val("member_id");
    const date = val("date");
    const amount = Number(val("amount"));
    if (!member_id) throw new Error("Please select a member.");
    if (!date) throw new Error("Please select a valid date.");
    if (isNaN(amount) || amount <= 0 || amount >= 10000000) {
      throw new Error("Please enter a valid amount between ৳0.01 and ৳9,999,999.");
    }
    return await db.from("payments").insert({
      member_id,
      date,
      amount,
      method: val("method") || "Cash",
      reference: val("reference").slice(0, 100),
    });
  }, "Record saved");

  if (!w.isAdmin) return null;

  const title =
    kind === "member" ? "Add member" : kind === "expense" ? "Add expense" : "Add payment";
  const selectClass =
    "mt-2 h-11 w-full rounded-xl border bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary";

  const defaultMealCats = [
    "Rice",
    "Vegetables",
    "Fish & meat",
    "Eggs",
    "Cooking oil",
    "Spices",
    "Other food",
  ];
  const defaultHouseCats = ["Wi-Fi", "Electricity", "Gas", "Water", "Cleaning", "Other household"];
  const availableCategories = (type === "meal"
    ? w.mess?.meal_categories
    : w.mess?.household_categories
  )?.length
    ? type === "meal"
      ? w.mess?.meal_categories
      : w.mess?.household_categories
    : type === "meal"
      ? defaultMealCats
      : defaultHouseCats;

  const eligibleMembers = w.members.filter((m) => m.status === "active");

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus />
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[95vw] max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-6 rounded-2xl sm:rounded-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const formData = new FormData(e.currentTarget);
              const submittedDate = String(formData.get("date") ?? date).trim();
              await save.mutateAsync(formData);
              const savedMonth = submittedDate.slice(0, 7);
              if (kind !== "member" && /^\d{4}-\d{2}$/.test(savedMonth) && savedMonth !== w.month) {
                setMonth(savedMonth);
              }
              setOpen(false);
            } catch {
              // Toast displays error, form remains open for corrections
            }
          }}
          className="space-y-4"
        >
          {kind === "member" ? (
            <>
              <div>
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  name="name"
                  required
                  maxLength={80}
                  placeholder="e.g. Tanvir Ahmed"
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="phone">Phone Number (optional)</Label>
                <Input
                  id="phone"
                  name="phone"
                  maxLength={30}
                  placeholder="e.g. 01700000000"
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="room">Room / Seat (optional)</Label>
                <Input
                  id="room"
                  name="room"
                  maxLength={30}
                  placeholder="e.g. 302-B"
                  className="mt-2"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  name="date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="mt-2"
                />
                {/^\d{4}-\d{2}$/.test(date.slice(0, 7)) && date.slice(0, 7) !== w.month && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Will be recorded in {monthLabel(date.slice(0, 7))}.
                  </p>
                )}
              </div>

              {kind === "payment" ? (
                <div>
                  <Label htmlFor="member_id">Member</Label>
                  {eligibleMembers.length === 0 ? (
                    <p className="mt-2 text-sm text-destructive">
                      No active members found. Please add a member first.
                    </p>
                  ) : (
                    <select id="member_id" name="member_id" required className={selectClass}>
                      {eligibleMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} {m.room ? `(${m.room})` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                <>
                  <div>
                    <Label htmlFor="type">Expense Type</Label>
                    <select
                      id="type"
                      value={type}
                      onChange={(e) => setType(e.target.value as "meal" | "household")}
                      className={selectClass}
                    >
                      <option value="meal">Meal / Food Bazar</option>
                      <option value="household">Household Bill / Utility</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="category">Category</Label>
                    <select id="category" name="category" required className={selectClass}>
                      {availableCategories?.map((c: string) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="description">Description (optional)</Label>
                    <Input
                      id="description"
                      name="description"
                      maxLength={300}
                      placeholder="e.g. Weekly chicken and spices"
                      className="mt-2"
                    />
                  </div>
                </>
              )}

              <div>
                <Label htmlFor="amount">Amount (৳)</Label>
                <Input
                  id="amount"
                  name="amount"
                  type="number"
                  min="0.01"
                  max="9999999.99"
                  step="0.01"
                  required
                  placeholder="0.00"
                  className="mt-2"
                />
              </div>

              <div>
                <Label htmlFor="method">Payment Method</Label>
                <select id="method" name="method" className={selectClass}>
                  {["Cash", "bKash", "Nagad", "Rocket", "Bank transfer"].map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </div>

              {kind === "payment" && (
                <div>
                  <Label htmlFor="reference">Reference / TrxID (optional)</Label>
                  <Input
                    id="reference"
                    name="reference"
                    maxLength={100}
                    placeholder="e.g. TrxID 9H4K2M"
                    className="mt-2"
                  />
                </div>
              )}
            </>
          )}

          <Button
            className="w-full"
            disabled={save.isPending || (kind === "payment" && eligibleMembers.length === 0)}
          >
            {save.isPending && <Loader2 className="animate-spin" />}
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditExpenseDialog({
  expense,
  trigger,
}: {
  expense: {
    id: string;
    date: string;
    type: string;
    category: string;
    description?: string;
    amount: number | string;
    method: string;
  };
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"meal" | "household">(
    expense.type === "household" ? "household" : "meal",
  );
  const [category, setCategory] = useState(expense.category);
  const [date, setDate] = useState(expense.date);
  const [amount, setAmount] = useState(String(expense.amount));
  const [description, setDescription] = useState(expense.description || "");
  const [method, setMethod] = useState(expense.method || "Cash");
  const w = useWorkspace();
  const { setMonth } = useMonth();
  const qc = useQueryClient();

  const handleOpenChange = (isOpen: boolean) => {
    setOpen(isOpen);
    if (isOpen) {
      setType(expense.type === "household" ? "household" : "meal");
      setCategory(expense.category);
      setDate(expense.date);
      setAmount(String(expense.amount));
      setDescription(expense.description || "");
      setMethod(expense.method || "Cash");
    }
  };

  const save = useMutation({
    mutationFn: async (e: React.FormEvent) => {
      e.preventDefault();
      const numAmount = Number(amount);
      if (!date) throw new Error("Please select a valid date.");
      if (!category) throw new Error("Please select an expense category.");
      if (isNaN(numAmount) || numAmount <= 0 || numAmount >= 10000000) {
        throw new Error("Please enter a valid amount between ৳0.01 and ৳9,999,999.");
      }
      const res = await db
        .from("mess_expenses")
        .update({
          date,
          type,
          category: category.slice(0, 60),
          description: description.slice(0, 300),
          amount: numAmount,
          method: method || "Cash",
        })
        .eq("id", expense.id);

      if (res && (res as { error?: { message?: string } }).error) {
        throw new Error((res as { error: { message: string } }).error.message);
      }
      setOpen(false);
    },
    onSuccess: () => {
      const savedMonth = date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(savedMonth) && savedMonth !== w.month) {
        setMonth(savedMonth);
      }
      toast.success("Expense updated");
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!w.isAdmin) return null;

  const selectClass =
    "mt-2 h-11 w-full rounded-xl border bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary";

  const defaultMealCats = [
    "Rice",
    "Vegetables",
    "Fish & meat",
    "Eggs",
    "Cooking oil",
    "Spices",
    "Other food",
  ];
  const defaultHouseCats = ["Wi-Fi", "Electricity", "Gas", "Water", "Cleaning", "Other household"];
  const availableCategories = (type === "meal"
    ? w.mess?.meal_categories
    : w.mess?.household_categories
  )?.length
    ? type === "meal"
      ? w.mess?.meal_categories
      : w.mess?.household_categories
    : type === "meal"
      ? defaultMealCats
      : defaultHouseCats;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="ghost" size="icon" aria-label="Edit expense" title="Edit expense">
            <Pencil className="h-4 w-4 text-muted-foreground hover:text-foreground" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Expense</DialogTitle>
        </DialogHeader>
        <form onSubmit={save.mutate} className="space-y-4 pt-2">
          <div>
            <Label htmlFor="edit-date">Date</Label>
            <Input
              id="edit-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="mt-2"
            />
          </div>

          <div>
            <Label htmlFor="edit-type">Expense Type</Label>
            <select
              id="edit-type"
              value={type}
              onChange={(e) => {
                const newType = e.target.value as "meal" | "household";
                setType(newType);
                const cats =
                  newType === "meal"
                    ? w.mess?.meal_categories?.length
                      ? w.mess.meal_categories
                      : defaultMealCats
                    : w.mess?.household_categories?.length
                      ? w.mess.household_categories
                      : defaultHouseCats;
                if (cats && cats.length > 0 && !cats.includes(category)) {
                  setCategory(cats[0] ?? "");
                }
              }}
              className={selectClass}
            >
              <option value="meal">Meal / Food Bazar</option>
              <option value="household">Household Bill / Utility</option>
            </select>
          </div>

          <div>
            <Label htmlFor="edit-category">Category</Label>
            <select
              id="edit-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              required
              className={selectClass}
            >
              {availableCategories?.map((c: string) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="edit-description">Description (optional)</Label>
            <Input
              id="edit-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={300}
              placeholder="e.g. Weekly chicken and spices"
              className="mt-2"
            />
          </div>

          <div>
            <Label htmlFor="edit-amount">Amount (৳)</Label>
            <Input
              id="edit-amount"
              type="number"
              min="0.01"
              max="9999999.99"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="mt-2"
            />
          </div>

          <div>
            <Label htmlFor="edit-method">Payment Method</Label>
            <select
              id="edit-method"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className={selectClass}
            >
              {["Cash", "bKash", "Nagad", "Rocket", "Bank transfer"].map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={save.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
