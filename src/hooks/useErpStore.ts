import { useEffect, useState, useCallback, useMemo } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../firebase';
import {
  createSampleActivityLogs,
  createSampleAdjustments,
  createSampleAttendance,
  createSampleBankAccounts,
  createSampleBankTransactions,
  createSampleBills,
  createSampleBoqs,
  createSampleChartAccounts,
  createSampleContractors,
  createSampleCreditNotes,
  createSampleDocuments,
  createSampleEmployees,
  createSampleExpenses,
  createSampleJournals,
  createSampleOrganization,
  createSamplePayments,
  createSamplePayRuns,
  createSampleProducts,
  createSamplePurchaseOrders,
  createSampleRecurringTemplates,
  createSampleSales,
  createSampleShifts,
  createSampleStaffAdvances,
  createSampleStockTransfers,
  createSampleSuppliers,
  orgToSettings,
} from '../data/sampleData';
import type {
  ActivityLog,
  AttendanceRecord,
  BankAccount,
  BankTransaction,
  BillOfQuantities,
  ChartAccount,
  Contractor,
  CreditNote,
  Employee,
  Expense,
  JournalEntry,
  Organization,
  OrgInvite,
  OrgMember,
  PaymentRecord,
  PayRun,
  Product,
  PurchaseOrder,
  RecurringTemplate,
  Sale,
  ShopSettings,
  StaffAdvance,
  StockAdjustment,
  StockTransfer,
  Supplier,
  TillShift,
  TradeDocument,
  UserRole,
  VendorBill,
} from '../types';

const PREVIEW_ORG_ID = 'preview-org';
const PREVIEW_OWNER = 'preview';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function useErpStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [needsExternalBrowser, setNeedsExternalBrowser] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [organizations, setOrganizations] = useState<Organization[]>(() => [
    createSampleOrganization(PREVIEW_ORG_ID, PREVIEW_OWNER),
  ]);
  const [pendingInvites, setPendingInvites] = useState<OrgInvite[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>(PREVIEW_ORG_ID);
  const [previewRole, setPreviewRole] = useState<UserRole>('owner');

  const [products, setProducts] = useState<Product[]>(() =>
    createSampleProducts(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [sales, setSales] = useState<Sale[]>(() =>
    createSampleSales(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [boqs, setBoqs] = useState<BillOfQuantities[]>(() =>
    createSampleBoqs(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [contractors, setContractors] = useState<Contractor[]>(() =>
    createSampleContractors(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [suppliers, setSuppliers] = useState<Supplier[]>(() =>
    createSampleSuppliers(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(() =>
    createSamplePurchaseOrders(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [documents, setDocuments] = useState<TradeDocument[]>(() =>
    createSampleDocuments(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [shifts, setShifts] = useState<TillShift[]>(() =>
    createSampleShifts(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    createSampleExpenses(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [journals, setJournals] = useState<JournalEntry[]>(() =>
    createSampleJournals(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [stockAdjustments, setStockAdjustments] = useState<StockAdjustment[]>(
    () => createSampleAdjustments(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>(() =>
    createSampleActivityLogs(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [employees, setEmployees] = useState<Employee[]>(() =>
    createSampleEmployees(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [payRuns, setPayRuns] = useState<PayRun[]>(() =>
    createSamplePayRuns(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [bills, setBills] = useState<VendorBill[]>(() =>
    createSampleBills(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>(() =>
    createSampleCreditNotes(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [payments, setPayments] = useState<PaymentRecord[]>(() =>
    createSamplePayments(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [recurringTemplates, setRecurringTemplates] = useState<
    RecurringTemplate[]
  >(() => createSampleRecurringTemplates(PREVIEW_ORG_ID, PREVIEW_OWNER));
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>(() =>
    createSampleBankAccounts(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [bankTransactions, setBankTransactions] = useState<BankTransaction[]>(
    () => createSampleBankTransactions(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [stockTransfers, setStockTransfers] = useState<StockTransfer[]>(() =>
    createSampleStockTransfers(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [chartAccounts, setChartAccounts] = useState<ChartAccount[]>(() =>
    createSampleChartAccounts(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() =>
    createSampleAttendance(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );
  const [staffAdvances, setStaffAdvances] = useState<StaffAdvance[]>(() =>
    createSampleStaffAdvances(PREVIEW_ORG_ID, PREVIEW_OWNER)
  );

  const isPreview = !user;

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const activeOrg = useMemo(() => {
    return (
      organizations.find((o) => o.id === activeOrgId) ||
      organizations[0] ||
      createSampleOrganization(
        PREVIEW_ORG_ID,
        user?.uid || PREVIEW_OWNER,
        user?.email || 'owner@buildforge.co.zw',
        user?.displayName || 'Shop Owner'
      )
    );
  }, [organizations, activeOrgId, user]);

  const settings: ShopSettings = useMemo(
    () => orgToSettings(activeOrg),
    [activeOrg]
  );

  const currentRole: UserRole = useMemo(() => {
    if (!user) return previewRole;
    if (activeOrg.ownerId === user.uid) return 'owner';
    return activeOrg.memberRoles?.[user.uid] || 'cashier';
  }, [user, activeOrg, previewRole]);

  // 1. Auth, Organizations, and Pending Invites listeners
  useEffect(() => {
    let orgUnsub: Unsubscribe | null = null;
    let invUnsub: Unsubscribe | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      orgUnsub?.();
      invUnsub?.();
      orgUnsub = null;
      invUnsub = null;

      setUser(currentUser);
      setAuthReady(true);
      setSyncError(null);

      if (!currentUser) {
        const sampleOrg = createSampleOrganization(
          PREVIEW_ORG_ID,
          PREVIEW_OWNER
        );
        setOrganizations([sampleOrg]);
        setPendingInvites([]);
        setActiveOrgId(PREVIEW_ORG_ID);
        setProducts(createSampleProducts(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setSales(createSampleSales(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setBoqs(createSampleBoqs(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setContractors(createSampleContractors(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setSuppliers(createSampleSuppliers(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setPurchaseOrders(
          createSamplePurchaseOrders(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setDocuments(createSampleDocuments(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setShifts(createSampleShifts(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setExpenses(createSampleExpenses(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setJournals(createSampleJournals(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setStockAdjustments(
          createSampleAdjustments(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setActivityLogs(
          createSampleActivityLogs(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setEmployees(createSampleEmployees(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setPayRuns(createSamplePayRuns(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setBills(createSampleBills(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setCreditNotes(createSampleCreditNotes(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setPayments(createSamplePayments(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setRecurringTemplates(
          createSampleRecurringTemplates(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setBankAccounts(
          createSampleBankAccounts(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setBankTransactions(
          createSampleBankTransactions(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setStockTransfers(
          createSampleStockTransfers(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setChartAccounts(
          createSampleChartAccounts(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        setAttendance(createSampleAttendance(PREVIEW_ORG_ID, PREVIEW_OWNER));
        setStaffAdvances(
          createSampleStaffAdvances(PREVIEW_ORG_ID, PREVIEW_OWNER)
        );
        return;
      }

      const uid = currentUser.uid;
      const orgQ = query(
        collection(db, 'organizations'),
        where('memberIds', 'array-contains', uid)
      );

      orgUnsub = onSnapshot(
        orgQ,
        (snap) => {
          const orgs = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as Omit<Organization, 'id'>) })
          );
          setOrganizations(orgs);
          setActiveOrgId((prev) => {
            if (orgs.some((o) => o.id === prev)) return prev;
            return orgs[0]?.id || '';
          });
        },
        (err) => {
          setSyncError(err.message);
          handleFirestoreError(err, OperationType.LIST, 'organizations');
        }
      );

      if (currentUser.emailVerified && currentUser.email) {
        const invQ = query(
          collection(db, 'orgInvites'),
          where('email', '==', currentUser.email.toLowerCase())
        );
        invUnsub = onSnapshot(
          invQ,
          (snap) => {
            const invs = snap.docs.map(
              (d) => ({ id: d.id, ...(d.data() as Omit<OrgInvite, 'id'>) })
            );
            setPendingInvites(invs);
          },
          () => {
            setPendingInvites([]);
          }
        );
      }
    });

    return () => {
      orgUnsub?.();
      invUnsub?.();
      unsubAuth();
    };
  }, []);

  // 2. Tenant-scoped collections listeners
  useEffect(() => {
    if (!user || !activeOrgId || activeOrgId === PREVIEW_ORG_ID) {
      if (user && !activeOrgId) {
        setProducts([]);
        setSales([]);
        setBoqs([]);
        setContractors([]);
        setSuppliers([]);
        setPurchaseOrders([]);
        setDocuments([]);
        setShifts([]);
        setExpenses([]);
        setJournals([]);
        setStockAdjustments([]);
        setActivityLogs([]);
      }
      return;
    }

    const unsubs: Unsubscribe[] = [];
    const bindTenantCollection = <T extends { id: string }>(
      colName: string,
      setter: (items: T[]) => void
    ) => {
      const q = query(
        collection(db, colName),
        where('orgId', '==', activeOrgId)
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const rows = snap.docs.map(
              (d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T
            );
            setter(rows);
          },
          (err) => {
            setSyncError(err.message);
            handleFirestoreError(err, OperationType.LIST, colName);
          }
        )
      );
    };

    bindTenantCollection<Product>('products', setProducts);
    bindTenantCollection<Sale>('sales', setSales);
    bindTenantCollection<BillOfQuantities>('boqs', setBoqs);
    bindTenantCollection<Contractor>('contractors', setContractors);
    bindTenantCollection<Supplier>('suppliers', setSuppliers);
    bindTenantCollection<PurchaseOrder>('purchaseOrders', setPurchaseOrders);
    bindTenantCollection<TradeDocument>('documents', setDocuments);
    bindTenantCollection<TillShift>('shifts', setShifts);
    if (currentRole !== 'cashier') {
      bindTenantCollection<Expense>('expenses', setExpenses);
      bindTenantCollection<JournalEntry>('journals', setJournals);
      bindTenantCollection<StockAdjustment>(
        'stockAdjustments',
        setStockAdjustments
      );
      bindTenantCollection<ActivityLog>('activityLogs', setActivityLogs);
      bindTenantCollection<Employee>('employees', setEmployees);
      bindTenantCollection<PayRun>('payRuns', setPayRuns);
      bindTenantCollection<VendorBill>('bills', setBills);
      bindTenantCollection<CreditNote>('creditNotes', setCreditNotes);
      bindTenantCollection<PaymentRecord>('payments', setPayments);
      bindTenantCollection<RecurringTemplate>(
        'recurringTemplates',
        setRecurringTemplates
      );
      bindTenantCollection<BankAccount>('bankAccounts', setBankAccounts);
      bindTenantCollection<BankTransaction>(
        'bankTransactions',
        setBankTransactions
      );
      bindTenantCollection<StockTransfer>('stockTransfers', setStockTransfers);
      bindTenantCollection<ChartAccount>('chartAccounts', setChartAccounts);
      bindTenantCollection<AttendanceRecord>('attendance', setAttendance);
      bindTenantCollection<StaffAdvance>('staffAdvances', setStaffAdvances);
    } else {
      setExpenses([]);
      setJournals([]);
      setStockAdjustments([]);
      setActivityLogs([]);
      setEmployees([]);
      setPayRuns([]);
      setBills([]);
      setCreditNotes([]);
      setPayments([]);
      setRecurringTemplates([]);
      setBankAccounts([]);
      setBankTransactions([]);
      setStockTransfers([]);
      setChartAccounts([]);
      setAttendance([]);
      setStaffAdvances([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, activeOrgId, currentRole]);

  const ensureAuthenticated = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGoogle();
    if (res.needsExternalBrowser) setNeedsExternalBrowser(true);
    if (res.errorMessage) setSyncError(res.errorMessage);
    return res.user;
  }, []);

  const ensureActiveOrg = useCallback(async (): Promise<{
    user: User;
    orgId: string;
  } | null> => {
    const activeUser = await ensureAuthenticated();
    if (!activeUser) return null;
    if (activeOrgId && activeOrgId !== PREVIEW_ORG_ID) {
      return { user: activeUser, orgId: activeOrgId };
    }
    const existing = organizations.find((o) => o.id !== PREVIEW_ORG_ID);
    if (existing) {
      setActiveOrgId(existing.id);
      return { user: activeUser, orgId: existing.id };
    }
    const orgRef = doc(collection(db, 'organizations'));
    const newOrg = createSampleOrganization(
      orgRef.id,
      activeUser.uid,
      activeUser.email || 'owner@buildforge.co.zw',
      activeUser.displayName || 'Shop Owner'
    );
    const { id: _id, ...payload } = newOrg;
    try {
      await setDoc(orgRef, stripUndefined(payload));
      setActiveOrgId(orgRef.id);
      return { user: activeUser, orgId: orgRef.id };
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `organizations/${orgRef.id}`
      );
    }
  }, [ensureAuthenticated, activeOrgId, organizations]);

  const isDateLocked = useCallback(
    (dateStr: string): boolean => {
      if (!settings.lockDate) return false;
      return dateStr <= settings.lockDate;
    },
    [settings.lockDate]
  );

  const appendAudit = (
    batch: ReturnType<typeof writeBatch>,
    orgId: string,
    u: User,
    action: string,
    reference: string,
    details: string
  ) => {
    const logRef = doc(collection(db, 'activityLogs'));
    batch.set(logRef, {
      orgId,
      ownerId: u.uid,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      actorName: (u.displayName || u.email || 'Staff').slice(0, 100),
      action: action.slice(0, 80),
      reference: reference.slice(0, 60),
      details: details.slice(0, 240),
    });
  };

  const createOrganization = useCallback(
    async (
      name: string,
      address?: string,
      branches?: string[]
    ): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser) return false;
      const orgRef = doc(collection(db, 'organizations'));
      const base = createSampleOrganization(
        orgRef.id,
        activeUser.uid,
        activeUser.email || 'owner@buildforge.co.zw',
        activeUser.displayName || 'Shop Owner'
      );
      const { id: _id, ...payload } = {
        ...base,
        name: name.trim(),
        address: address?.trim() || base.address,
        branches: branches && branches.length > 0 ? branches : base.branches,
      };
      try {
        await setDoc(orgRef, stripUndefined(payload));
        setActiveOrgId(orgRef.id);
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `organizations/${orgRef.id}`
        );
      }
    },
    [ensureAuthenticated]
  );

  const acceptInvitation = useCallback(
    async (invite: OrgInvite): Promise<boolean> => {
      const activeUser = await ensureAuthenticated();
      if (!activeUser || !activeUser.email) return false;
      const batch = writeBatch(db);
      batch.delete(doc(db, 'orgInvites', invite.id));
      batch.update(doc(db, 'organizations', invite.orgId), {
        memberIds: arrayUnion(activeUser.uid),
        [`memberRoles.${activeUser.uid}`]: invite.role,
        updatedAt: new Date().toISOString(),
      });
      try {
        await batch.commit();
        setActiveOrgId(invite.orgId);
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `organizations/${invite.orgId}`
        );
      }
    },
    [ensureAuthenticated]
  );

  const inviteMember = useCallback(
    async (name: string, email: string, role: UserRole): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const normalized = email.trim().toLowerCase();
      if (!normalized) return false;
      const existingMembers = activeOrg.members || [];
      if (existingMembers.some((m) => m.email.toLowerCase() === normalized)) {
        return false;
      }
      const inviteId = `${ctx.orgId}_${normalized}`;
      const nextMembers: OrgMember[] = [
        ...existingMembers,
        { name: name.trim(), email: normalized, role, active: true },
      ];
      const batch = writeBatch(db);
      batch.set(doc(db, 'orgInvites', inviteId), {
        orgId: ctx.orgId,
        orgName: activeOrg.name,
        email: normalized,
        name: name.trim(),
        role,
        invitedBy: ctx.user.uid,
        createdAt: new Date().toISOString().slice(0, 10),
      });
      batch.update(doc(db, 'organizations', ctx.orgId), {
        members: nextMembers,
        updatedAt: new Date().toISOString(),
      });
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `orgInvites/${inviteId}`
        );
      }
    },
    [ensureActiveOrg, activeOrg]
  );

  const updateMemberRole = useCallback(
    async (email: string, role: UserRole, active: boolean): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const target = (activeOrg.members || []).find(
        (m) => m.email.toLowerCase() === email.toLowerCase()
      );
      if (!target) return false;
      const nextMembers = (activeOrg.members || []).map((m) =>
        m.email.toLowerCase() === email.toLowerCase()
          ? { ...m, role, active }
          : m
      );
      const nextMemberRoles = { ...(activeOrg.memberRoles || {}) };
      let nextMemberIds = [...(activeOrg.memberIds || [])];
      if (target.uid && target.uid !== activeOrg.ownerId) {
        if (active) {
          nextMemberRoles[target.uid] = role;
          if (!nextMemberIds.includes(target.uid)) nextMemberIds.push(target.uid);
        } else {
          delete nextMemberRoles[target.uid];
          nextMemberIds = nextMemberIds.filter((id) => id !== target.uid);
        }
      }
      try {
        await updateDoc(doc(db, 'organizations', ctx.orgId), {
          members: nextMembers,
          memberIds: nextMemberIds,
          memberRoles: nextMemberRoles,
          updatedAt: new Date().toISOString(),
        });
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `organizations/${ctx.orgId}`
        );
      }
    },
    [ensureActiveOrg, activeOrg]
  );

  const seedSampleData = useCallback(async (): Promise<boolean> => {
    const ctx = await ensureActiveOrg();
    if (!ctx) return false;
    setSeeding(true);
    try {
      const { user: u, orgId } = ctx;
      const prefix = orgId.slice(0, 8);
      const batch = writeBatch(db);
      for (const p of createSampleProducts(orgId, u.uid)) {
        const { id, ...rest } = p;
        batch.set(doc(db, 'products', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const s of createSampleSales(orgId, u.uid)) {
        const { id, ...rest } = s;
        batch.set(doc(db, 'sales', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const b of createSampleBoqs(orgId, u.uid)) {
        const { id, ...rest } = b;
        batch.set(doc(db, 'boqs', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const c of createSampleContractors(orgId, u.uid)) {
        const { id, ...rest } = c;
        batch.set(
          doc(db, 'contractors', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const sup of createSampleSuppliers(orgId, u.uid)) {
        const { id, ...rest } = sup;
        batch.set(
          doc(db, 'suppliers', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const po of createSamplePurchaseOrders(orgId, u.uid)) {
        const { id, ...rest } = po;
        batch.set(
          doc(db, 'purchaseOrders', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const td of createSampleDocuments(orgId, u.uid)) {
        const { id, ...rest } = td;
        batch.set(
          doc(db, 'documents', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const sh of createSampleShifts(orgId, u.uid)) {
        const { id, ...rest } = sh;
        batch.set(doc(db, 'shifts', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const ex of createSampleExpenses(orgId, u.uid)) {
        const { id, ...rest } = ex;
        batch.set(doc(db, 'expenses', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const j of createSampleJournals(orgId, u.uid)) {
        const { id, ...rest } = j;
        batch.set(doc(db, 'journals', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const adj of createSampleAdjustments(orgId, u.uid)) {
        const { id, ...rest } = adj;
        batch.set(
          doc(db, 'stockAdjustments', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const act of createSampleActivityLogs(orgId, u.uid)) {
        const { id, ...rest } = act;
        batch.set(
          doc(db, 'activityLogs', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const emp of createSampleEmployees(orgId, u.uid)) {
        const { id, ...rest } = emp;
        batch.set(
          doc(db, 'employees', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const pr of createSamplePayRuns(orgId, u.uid)) {
        const { id, ...rest } = pr;
        batch.set(
          doc(db, 'payRuns', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const bl of createSampleBills(orgId, u.uid)) {
        const { id, ...rest } = bl;
        batch.set(doc(db, 'bills', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const cn of createSampleCreditNotes(orgId, u.uid)) {
        const { id, ...rest } = cn;
        batch.set(
          doc(db, 'creditNotes', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const pm of createSamplePayments(orgId, u.uid)) {
        const { id, ...rest } = pm;
        batch.set(doc(db, 'payments', `${prefix}-${id}`), stripUndefined(rest));
      }
      for (const rt of createSampleRecurringTemplates(orgId, u.uid)) {
        const { id, ...rest } = rt;
        batch.set(
          doc(db, 'recurringTemplates', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const ba of createSampleBankAccounts(orgId, u.uid)) {
        const { id, ...rest } = ba;
        batch.set(
          doc(db, 'bankAccounts', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const bt of createSampleBankTransactions(orgId, u.uid)) {
        const { id, ...rest } = bt;
        batch.set(
          doc(db, 'bankTransactions', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const st of createSampleStockTransfers(orgId, u.uid)) {
        const { id, ...rest } = st;
        batch.set(
          doc(db, 'stockTransfers', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const ca of createSampleChartAccounts(orgId, u.uid)) {
        const { id, ...rest } = ca;
        batch.set(
          doc(db, 'chartAccounts', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const at of createSampleAttendance(orgId, u.uid)) {
        const { id, ...rest } = at;
        batch.set(
          doc(db, 'attendance', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      for (const sa of createSampleStaffAdvances(orgId, u.uid)) {
        const { id, ...rest } = sa;
        batch.set(
          doc(db, 'staffAdvances', `${prefix}-${id}`),
          stripUndefined(rest)
        );
      }
      await batch.commit();
      return true;
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
      handleFirestoreError(err, OperationType.WRITE, 'batch_seed');
    } finally {
      setSeeding(false);
    }
  }, [ensureActiveOrg]);

  const saveSettings = useCallback(
    async (next: Omit<ShopSettings, 'ownerId' | 'id'>): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        await updateDoc(
          doc(db, 'organizations', ctx.orgId),
          stripUndefined({
            name: next.shopName,
            address: next.address,
            phone: next.phone,
            taxNumber: next.taxNumber,
            baseCurrency: next.baseCurrency,
            secondaryCurrency: next.secondaryCurrency,
            exchangeRate: next.exchangeRate,
            vatRate: next.vatRate,
            vatRegistered: next.vatRegistered,
            branches: next.branches,
            returnsPolicy: next.returnsPolicy,
            receiptFooter: next.receiptFooter,
            brandColor: next.brandColor,
            logoDataUrl: next.logoDataUrl,
            lockDate: next.lockDate,
            cashierMaxDiscount: next.cashierMaxDiscount,
            managerMaxDiscount: next.managerMaxDiscount,
            allowNegativeStock: next.allowNegativeStock,
            receiptPaperMm: next.receiptPaperMm,
            fiscalDeviceId: next.fiscalDeviceId,
            fiscalEnabled: next.fiscalEnabled,
            website: next.website,
            activeModules: next.activeModules,
            erpConfig: next.erpConfig,
            updatedAt: new Date().toISOString(),
          })
        );
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `organizations/${ctx.orgId}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const saveProduct = useCallback(
    async (
      product: Omit<Product, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'products', existingId),
            stripUndefined({
              ...product,
              updatedAt: new Date().toISOString(),
            })
          );
        } else {
          const ref = doc(collection(db, 'products'));
          await setDoc(
            ref,
            stripUndefined({
              ...product,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
              updatedAt: new Date().toISOString(),
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `products/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const deleteProduct = useCallback(
    async (productId: string): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        await deleteDoc(doc(db, 'products', productId));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
      }
    },
    [ensureActiveOrg]
  );

  const recordSale = useCallback(
    async (
      sale: Omit<Sale, 'ownerId' | 'orgId' | 'id'>,
      stockAdjustmentsList: {
        productId: string;
        branch: string;
        newQty: number;
      }[],
      contractorBalanceUpdate?: { contractorId: string; newBalance: number }
    ): Promise<boolean> => {
      if (isDateLocked(sale.date)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const saleRef = doc(collection(db, 'sales'));
      batch.set(
        saleRef,
        stripUndefined({
          ...sale,
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
          servedBy: ctx.user.displayName || ctx.user.email || 'Staff',
        })
      );

      for (const adj of stockAdjustmentsList) {
        const prod = products.find((p) => p.id === adj.productId);
        if (prod) {
          batch.update(doc(db, 'products', adj.productId), {
            branchStock: {
              ...prod.branchStock,
              [adj.branch]: Math.max(0, adj.newQty),
            },
            updatedAt: new Date().toISOString(),
          });
        }
      }

      if (contractorBalanceUpdate) {
        batch.update(
          doc(db, 'contractors', contractorBalanceUpdate.contractorId),
          {
            currentBalance: contractorBalanceUpdate.newBalance,
            lastActivityDate: sale.date,
          }
        );
      }

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Till sale',
        sale.invoiceNumber,
        `${sale.customerName} — $${sale.total.toFixed(2)} (${sale.paymentMethod})`
      );

      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `sales/${saleRef.id}`);
      }
    },
    [ensureActiveOrg, products, isDateLocked, settings.lockDate]
  );

  const voidOrReturnSale = useCallback(
    async (
      sale: Sale,
      mode: 'void' | 'return',
      reason: string,
      restock: boolean,
      returnQtys?: Record<string, number>
    ): Promise<boolean> => {
      if (isDateLocked(sale.date)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;

      const batch = writeBatch(db);
      let refundTotal = 0;
      const updatedItems = sale.items.map((it) => {
        const qtyBack =
          mode === 'void'
            ? it.qty - (it.returnedQty || 0)
            : Math.min(
                it.qty - (it.returnedQty || 0),
                Math.max(0, returnQtys?.[it.productId] || 0)
              );
        if (qtyBack > 0) {
          refundTotal += (it.lineTotal / Math.max(1, it.qty)) * qtyBack;
          if (restock) {
            const prod = products.find((p) => p.id === it.productId);
            if (prod) {
              const cur = prod.branchStock[sale.branch] || 0;
              batch.update(doc(db, 'products', prod.id), {
                branchStock: { ...prod.branchStock, [sale.branch]: cur + qtyBack },
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }
        return {
          ...it,
          returnedQty: Number(((it.returnedQty || 0) + qtyBack).toFixed(2)),
        };
      });

      const refundWithVat = Number(
        (refundTotal * (1 + (settings.vatRate || 0) / 100)).toFixed(2)
      );
      const nextReturnedTotal = Number(
        ((sale.returnedTotal || 0) + refundWithVat).toFixed(2)
      );

      batch.update(
        doc(db, 'sales', sale.id),
        stripUndefined({
          items: updatedItems,
          returnedTotal: mode === 'void' ? sale.total : nextReturnedTotal,
          voidReason: reason.trim(),
          status: mode === 'void' ? 'Void' : 'Returned',
        })
      );

      if (sale.contractorId && sale.paymentMethod === 'Contractor Credit') {
        const ctr = contractors.find((c) => c.id === sale.contractorId);
        if (ctr) {
          const deduction = mode === 'void' ? sale.total : refundWithVat;
          batch.update(doc(db, 'contractors', ctr.id), {
            currentBalance: Math.max(
              0,
              Number((ctr.currentBalance - deduction).toFixed(2))
            ),
            lastActivityDate: new Date().toISOString().slice(0, 10),
          });
        }
      }

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        mode === 'void' ? 'Voided sale' : 'Sales return',
        sale.invoiceNumber,
        `${reason.trim()} (${restock ? 'restocked' : 'not restocked'})`
      );

      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
      }
    },
    [ensureActiveOrg, products, contractors, isDateLocked, settings.lockDate, settings.vatRate]
  );

  const saveBoq = useCallback(
    async (
      boq: Omit<BillOfQuantities, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          const { createdAt: _c, ...mutableFields } = boq;
          await updateDoc(
            doc(db, 'boqs', existingId),
            stripUndefined({
              ...mutableFields,
              updatedAt: new Date().toISOString().slice(0, 10),
            })
          );
        } else {
          const ref = doc(collection(db, 'boqs'));
          await setDoc(
            ref,
            stripUndefined({
              ...boq,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
              updatedAt: new Date().toISOString().slice(0, 10),
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `boqs/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const deleteBoq = useCallback(
    async (boqId: string): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        await deleteDoc(doc(db, 'boqs', boqId));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `boqs/${boqId}`);
      }
    },
    [ensureActiveOrg]
  );

  const saveContractor = useCallback(
    async (
      contractor: Omit<Contractor, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'contractors', existingId),
            stripUndefined({ ...contractor })
          );
        } else {
          const ref = doc(collection(db, 'contractors'));
          await setDoc(
            ref,
            stripUndefined({
              ...contractor,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `contractors/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const saveSupplier = useCallback(
    async (
      supplier: Omit<Supplier, 'ownerId' | 'orgId' | 'id'>
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const ref = doc(collection(db, 'suppliers'));
      try {
        await setDoc(
          ref,
          stripUndefined({
            ...supplier,
            orgId: ctx.orgId,
            ownerId: ctx.user.uid,
          })
        );
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `suppliers/${ref.id}`);
      }
    },
    [ensureActiveOrg]
  );

  const savePurchaseOrder = useCallback(
    async (
      po: Omit<PurchaseOrder, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'purchaseOrders', existingId),
            stripUndefined({ ...po })
          );
        } else {
          const ref = doc(collection(db, 'purchaseOrders'));
          await setDoc(
            ref,
            stripUndefined({ ...po, orgId: ctx.orgId, ownerId: ctx.user.uid })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `purchaseOrders/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const receivePurchaseOrder = useCallback(
    async (po: PurchaseOrder): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      batch.update(doc(db, 'purchaseOrders', po.id), { status: 'Received' });
      for (const item of po.items) {
        const prod = products.find((p) => p.id === item.productId);
        if (prod) {
          const currentQty = prod.branchStock[po.branch] || 0;
          batch.update(doc(db, 'products', prod.id), {
            branchStock: {
              ...prod.branchStock,
              [po.branch]: currentQty + item.qty,
            },
            updatedAt: new Date().toISOString(),
          });
        }
      }
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Received PO',
        po.poNumber,
        `${po.supplierName} into ${po.branch} ($${po.totalCost.toFixed(2)})`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `purchaseOrders/${po.id}`
        );
      }
    },
    [ensureActiveOrg, products]
  );

  const saveTradeDocument = useCallback(
    async (
      docData: Omit<TradeDocument, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'documents', existingId),
            stripUndefined({ ...docData })
          );
        } else {
          const ref = doc(collection(db, 'documents'));
          await setDoc(
            ref,
            stripUndefined({
              ...docData,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `documents/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const updateTradeDocumentStatus = useCallback(
    async (docId: string, status: string): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        await updateDoc(doc(db, 'documents', docId), { status });
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `documents/${docId}`);
      }
    },
    [ensureActiveOrg]
  );

  const saveShift = useCallback(
    async (
      shift: Omit<TillShift, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      if (existingId) {
        batch.update(doc(db, 'shifts', existingId), stripUndefined({ ...shift }));
        appendAudit(
          batch,
          ctx.orgId,
          ctx.user,
          shift.status === 'Closed' ? 'Closed till shift' : 'Updated till shift',
          shift.shiftNumber,
          `${shift.branch} — Gap: $${(shift.gapUsd || 0).toFixed(2)}`
        );
      } else {
        const ref = doc(collection(db, 'shifts'));
        batch.set(
          ref,
          stripUndefined({
            ...shift,
            orgId: ctx.orgId,
            ownerId: ctx.user.uid,
          })
        );
        appendAudit(
          batch,
          ctx.orgId,
          ctx.user,
          'Opened till shift',
          shift.shiftNumber,
          `${shift.branch} — Float $${shift.openingFloatUsd.toFixed(2)}`
        );
      }
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `shifts/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const saveExpense = useCallback(
    async (
      expense: Omit<Expense, 'ownerId' | 'orgId' | 'id'>
    ): Promise<boolean> => {
      if (isDateLocked(expense.date)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const ref = doc(collection(db, 'expenses'));
      batch.set(
        ref,
        stripUndefined({
          ...expense,
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
        })
      );
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Recorded expense',
        expense.expenseNumber,
        `${expense.category} — $${expense.amount.toFixed(2)}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `expenses/${ref.id}`);
      }
    },
    [ensureActiveOrg, isDateLocked, settings.lockDate]
  );

  const saveJournal = useCallback(
    async (
      journal: Omit<JournalEntry, 'ownerId' | 'orgId' | 'id'>
    ): Promise<boolean> => {
      if (isDateLocked(journal.date)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const ref = doc(collection(db, 'journals'));
      batch.set(
        ref,
        stripUndefined({
          ...journal,
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
        })
      );
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Manual journal',
        journal.journalNumber,
        `${journal.memo} — $${journal.totalAmount.toFixed(2)}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `journals/${ref.id}`);
      }
    },
    [ensureActiveOrg, isDateLocked, settings.lockDate]
  );

  const recordStockAdjustment = useCallback(
    async (
      product: Product,
      branch: string,
      countedQty: number,
      reason: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const prevQty = product.branchStock[branch] || 0;
      const deltaQty = Number((countedQty - prevQty).toFixed(2));
      const valueImpact = Number((deltaQty * product.costPrice).toFixed(2));
      const today = new Date().toISOString().slice(0, 10);

      const batch = writeBatch(db);
      batch.update(doc(db, 'products', product.id), {
        branchStock: { ...product.branchStock, [branch]: Math.max(0, countedQty) },
        updatedAt: new Date().toISOString(),
      });
      const adjRef = doc(collection(db, 'stockAdjustments'));
      batch.set(adjRef, {
        orgId: ctx.orgId,
        ownerId: ctx.user.uid,
        date: today,
        branch,
        productId: product.id,
        sku: product.sku,
        productName: product.name,
        unit: product.unit,
        previousQty: prevQty,
        countedQty: Math.max(0, countedQty),
        deltaQty,
        valueImpact,
        reason: reason.trim(),
        adjustedBy: ctx.user.displayName || ctx.user.email || 'Manager',
      });
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Stock adjustment',
        product.sku,
        `${branch}: ${deltaQty >= 0 ? '+' : ''}${deltaQty} ${product.unit} (${reason.trim()})`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `stockAdjustments/${adjRef.id}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const bulkImportRecords = useCallback(
    async (
      targetCollection: 'products' | 'contractors' | 'suppliers',
      records: Record<string, unknown>[]
    ): Promise<number> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return 0;
      let imported = 0;
      const chunkSize = 350;
      for (let i = 0; i < records.length; i += chunkSize) {
        const chunk = records.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const rec of chunk) {
          const ref = doc(collection(db, targetCollection));
          batch.set(
            ref,
            stripUndefined({
              ...rec,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
            })
          );
          imported += 1;
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `${targetCollection}/batch_import`
          );
        }
      }
      return imported;
    },
    [ensureActiveOrg]
  );

  const saveEmployee = useCallback(
    async (
      emp: Omit<Employee, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'employees', existingId),
            stripUndefined({ ...emp })
          );
        } else {
          const ref = doc(collection(db, 'employees'));
          await setDoc(
            ref,
            stripUndefined({
              ...emp,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `employees/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const deleteEmployee = useCallback(
    async (employeeId: string): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        await deleteDoc(doc(db, 'employees', employeeId));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `employees/${employeeId}`);
      }
    },
    [ensureActiveOrg]
  );

  const runPayroll = useCallback(
    async (
      payRun: Omit<PayRun, 'ownerId' | 'orgId' | 'id'>,
      advanceRepayments?: {
        advanceId: string;
        amount: number;
        currentBalance: number;
      }[]
    ): Promise<boolean> => {
      if (isDateLocked(payRun.payDate)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const prRef = doc(collection(db, 'payRuns'));
      batch.set(
        prRef,
        stripUndefined({
          ...payRun,
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
        })
      );
      const expRef = doc(collection(db, 'expenses'));
      batch.set(expRef, {
        orgId: ctx.orgId,
        ownerId: ctx.user.uid,
        expenseNumber: `EXP-${payRun.runNumber}`,
        date: payRun.payDate,
        branch: settings.branches[0] || 'Main Yard',
        category: 'Salaries & Wages',
        description: `Payroll Run ${payRun.runNumber} (${payRun.period}) — ${payRun.lines.length} staff`,
        paidFrom: payRun.paidFrom,
        amount: payRun.grossTotal,
        reference: payRun.runNumber,
      });
      if (advanceRepayments && advanceRepayments.length > 0) {
        for (const r of advanceRepayments) {
          if (r.amount <= 0) continue;
          const nextBal = Math.max(
            0,
            Number((r.currentBalance - r.amount).toFixed(2))
          );
          batch.update(doc(db, 'staffAdvances', r.advanceId), {
            balanceRemaining: nextBal,
            status: nextBal <= 0.01 ? 'Repaid' : 'Open',
          });
        }
      }
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Posted payroll',
        payRun.runNumber,
        `${payRun.period} — ${payRun.lines.length} staff, Gross $${payRun.grossTotal.toFixed(2)}, Net $${payRun.netTotal.toFixed(2)}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `payRuns/${prRef.id}`);
      }
    },
    [ensureActiveOrg, isDateLocked, settings.lockDate, settings.branches]
  );

  const saveBill = useCallback(
    async (
      bill: Omit<VendorBill, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      if (isDateLocked(bill.billDate)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'bills', existingId),
            stripUndefined({ ...bill })
          );
        } else {
          const batch = writeBatch(db);
          const ref = doc(collection(db, 'bills'));
          batch.set(
            ref,
            stripUndefined({ ...bill, orgId: ctx.orgId, ownerId: ctx.user.uid })
          );
          appendAudit(
            batch,
            ctx.orgId,
            ctx.user,
            'Entered vendor bill',
            bill.billNumber,
            `${bill.vendorName} — $${bill.total.toFixed(2)}`
          );
          await batch.commit();
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `bills/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg, isDateLocked, settings.lockDate]
  );

  const saveCreditNote = useCallback(
    async (
      note: Omit<CreditNote, 'ownerId' | 'orgId' | 'id'>
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const ref = doc(collection(db, 'creditNotes'));
      batch.set(
        ref,
        stripUndefined({ ...note, orgId: ctx.orgId, ownerId: ctx.user.uid })
      );
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        note.kind === 'customer_credit' ? 'Customer credit note' : 'Vendor credit',
        note.noteNumber,
        `${note.partyName} — $${note.amount.toFixed(2)} (${note.reason})`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `creditNotes/${ref.id}`);
      }
    },
    [ensureActiveOrg]
  );

  const applyCreditNote = useCallback(
    async (note: CreditNote, targetBillId?: string): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      batch.update(doc(db, 'creditNotes', note.id), {
        remainingAmount: 0,
        status: 'Applied',
      });
      if (note.kind === 'customer_credit' && note.partyId) {
        const ctr = contractors.find((c) => c.id === note.partyId);
        if (ctr) {
          batch.update(doc(db, 'contractors', ctr.id), {
            currentBalance: Math.max(
              0,
              Number((ctr.currentBalance - note.remainingAmount).toFixed(2))
            ),
            lastActivityDate: new Date().toISOString().slice(0, 10),
          });
        }
      } else if (note.kind === 'vendor_credit' && targetBillId) {
        const bill = bills.find((b) => b.id === targetBillId);
        if (bill) {
          const nextBal = Math.max(
            0,
            Number((bill.balanceDue - note.remainingAmount).toFixed(2))
          );
          batch.update(doc(db, 'bills', bill.id), {
            balanceDue: nextBal,
            status: nextBal <= 0.01 ? 'Paid' : 'Partially Paid',
          });
        }
      }
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Applied credit note',
        note.noteNumber,
        `Applied $${note.remainingAmount.toFixed(2)} for ${note.partyName}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `creditNotes/${note.id}`
        );
      }
    },
    [ensureActiveOrg, contractors, bills]
  );

  const recordPayment = useCallback(
    async (
      pmt: Omit<PaymentRecord, 'ownerId' | 'orgId' | 'id'>
    ): Promise<boolean> => {
      if (isDateLocked(pmt.date)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const ref = doc(collection(db, 'payments'));
      batch.set(
        ref,
        stripUndefined({ ...pmt, orgId: ctx.orgId, ownerId: ctx.user.uid })
      );

      if (pmt.direction === 'received' && pmt.partyId) {
        const ctr = contractors.find((c) => c.id === pmt.partyId);
        if (ctr) {
          const nextBal = Math.max(
            0,
            Number((ctr.currentBalance - pmt.amount).toFixed(2))
          );
          batch.update(doc(db, 'contractors', ctr.id), {
            currentBalance: nextBal,
            lastActivityDate: pmt.date,
            payments: [
              {
                id: ref.id,
                date: pmt.date,
                amount: pmt.amount,
                method: pmt.method,
                reference: pmt.reference || pmt.paymentNumber,
              },
              ...(ctr.payments || []),
            ],
          });
        }
      } else if (pmt.direction === 'made' && pmt.documentId) {
        const bill = bills.find((b) => b.id === pmt.documentId);
        if (bill) {
          const nextBal = Math.max(
            0,
            Number((bill.balanceDue - pmt.amount).toFixed(2))
          );
          batch.update(doc(db, 'bills', bill.id), {
            balanceDue: nextBal,
            status: nextBal <= 0.01 ? 'Paid' : 'Partially Paid',
          });
        }
      }

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        pmt.direction === 'received' ? 'Payment received' : 'Payment made',
        pmt.paymentNumber,
        `${pmt.partyName} — $${pmt.amount.toFixed(2)} via ${pmt.method}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `payments/${ref.id}`);
      }
    },
    [ensureActiveOrg, contractors, bills, isDateLocked, settings.lockDate]
  );

  const saveRecurringTemplate = useCallback(
    async (
      tpl: Omit<RecurringTemplate, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'recurringTemplates', existingId),
            stripUndefined({ ...tpl })
          );
        } else {
          const ref = doc(collection(db, 'recurringTemplates'));
          await setDoc(
            ref,
            stripUndefined({ ...tpl, orgId: ctx.orgId, ownerId: ctx.user.uid })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `recurringTemplates/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const runRecurringTemplate = useCallback(
    async (tpl: RecurringTemplate): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const today = new Date().toISOString().slice(0, 10);
      const daysAhead =
        tpl.frequency === 'Weekly' ? 7 : tpl.frequency === 'Quarterly' ? 90 : 30;
      const nextDate = new Date(Date.now() + daysAhead * 86400000)
        .toISOString()
        .slice(0, 10);

      const batch = writeBatch(db);
      if (tpl.kind === 'invoice') {
        const vat = Number(((tpl.amount * settings.vatRate) / 100).toFixed(2));
        const total = Number((tpl.amount + vat).toFixed(2));
        const invNo = `INV-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
        const saleRef = doc(collection(db, 'sales'));
        batch.set(
          saleRef,
          stripUndefined({
            orgId: ctx.orgId,
            ownerId: ctx.user.uid,
            invoiceNumber: invNo,
            date: today,
            branch: tpl.branch,
            customerName: tpl.partyName,
            contractorId: tpl.partyId,
            servedBy: ctx.user.displayName || ctx.user.email || 'Auto',
            paymentMethod: 'Contractor Credit',
            currency: 'USD',
            items: [
              {
                productId: tpl.id,
                sku: 'REC-INV',
                name: tpl.profileName,
                category: tpl.category,
                unit: 'each',
                qty: 1,
                unitPrice: tpl.amount,
                costPrice: 0,
                lineTotal: tpl.amount,
              },
            ],
            subtotal: tpl.amount,
            vatAmount: vat,
            total,
            costTotal: 0,
            status: 'On Credit',
          })
        );
        if (tpl.partyId) {
          const ctr = contractors.find((c) => c.id === tpl.partyId);
          if (ctr) {
            batch.update(doc(db, 'contractors', ctr.id), {
              currentBalance: Number((ctr.currentBalance + total).toFixed(2)),
              lastActivityDate: today,
            });
          }
        }
      } else if (tpl.kind === 'expense') {
        const expRef = doc(collection(db, 'expenses'));
        batch.set(expRef, {
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
          expenseNumber: `EXP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
          date: today,
          branch: tpl.branch,
          category: tpl.category,
          description: `${tpl.profileName} (${tpl.partyName})`,
          paidFrom: 'Bank Transfer',
          amount: tpl.amount,
        });
      } else {
        const billRef = doc(collection(db, 'bills'));
        batch.set(billRef, {
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
          billNumber: `BILL-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
          vendorName: tpl.partyName,
          billDate: today,
          dueDate: nextDate,
          branch: tpl.branch,
          description: tpl.profileName,
          total: tpl.amount,
          balanceDue: tpl.amount,
          status: 'Open',
        });
      }

      batch.update(doc(db, 'recurringTemplates', tpl.id), {
        lastRunDate: today,
        nextRunDate: nextDate,
      });

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        `Generated recurring ${tpl.kind}`,
        tpl.profileName.slice(0, 50),
        `${tpl.partyName} — $${tpl.amount.toFixed(2)}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `recurringTemplates/${tpl.id}`
        );
      }
    },
    [ensureActiveOrg, contractors, settings.vatRate]
  );

  const saveBankAccount = useCallback(
    async (
      account: Omit<BankAccount, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'bankAccounts', existingId),
            stripUndefined({ ...account })
          );
        } else {
          const ref = doc(collection(db, 'bankAccounts'));
          await setDoc(
            ref,
            stripUndefined({
              ...account,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `bankAccounts/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const recordBankTransaction = useCallback(
    async (
      tx: Omit<BankTransaction, 'ownerId' | 'orgId' | 'id'>
    ): Promise<boolean> => {
      if (isDateLocked(tx.date)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const ref = doc(collection(db, 'bankTransactions'));
      batch.set(
        ref,
        stripUndefined({ ...tx, orgId: ctx.orgId, ownerId: ctx.user.uid })
      );

      const srcAcc = bankAccounts.find((a) => a.id === tx.accountId);
      if (srcAcc) {
        const delta = tx.type === 'Deposit' ? tx.amount : -tx.amount;
        batch.update(doc(db, 'bankAccounts', srcAcc.id), {
          currentBalance: Number((srcAcc.currentBalance + delta).toFixed(2)),
        });
      }
      if (
        (tx.type === 'Transfer' || tx.type === 'FX Conversion') &&
        tx.toAccountId
      ) {
        const dstAcc = bankAccounts.find((a) => a.id === tx.toAccountId);
        if (dstAcc) {
          const creditAmt =
            tx.type === 'FX Conversion' && tx.convertedAmount
              ? tx.convertedAmount
              : tx.amount;
          batch.update(doc(db, 'bankAccounts', dstAcc.id), {
            currentBalance: Number(
              (dstAcc.currentBalance + creditAmt).toFixed(2)
            ),
          });
        }
      }

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        `Bank ${tx.type}`,
        tx.txNumber,
        `${tx.accountName}${tx.toAccountName ? ` → ${tx.toAccountName}` : ''} (${tx.currency} ${tx.amount.toFixed(2)})`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `bankTransactions/${ref.id}`
        );
      }
    },
    [ensureActiveOrg, bankAccounts, isDateLocked, settings.lockDate]
  );

  const toggleBankReconciled = useCallback(
    async (tx: BankTransaction): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        await updateDoc(doc(db, 'bankTransactions', tx.id), {
          reconciled: !tx.reconciled,
        });
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `bankTransactions/${tx.id}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const transferStock = useCallback(
    async (params: {
      product: Product;
      fromBranch: string;
      toBranch: string;
      qty: number;
      note?: string;
    }): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const { product, fromBranch, toBranch, qty, note } = params;
      if (qty <= 0 || fromBranch === toBranch) return false;
      const curFrom = product.branchStock[fromBranch] || 0;
      const curTo = product.branchStock[toBranch] || 0;
      const today = new Date().toISOString().slice(0, 10);
      const trfNo = `TRF-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

      const batch = writeBatch(db);
      batch.update(doc(db, 'products', product.id), {
        branchStock: {
          ...product.branchStock,
          [fromBranch]: Math.max(0, Number((curFrom - qty).toFixed(2))),
          [toBranch]: Number((curTo + qty).toFixed(2)),
        },
        updatedAt: new Date().toISOString(),
      });
      const trfRef = doc(collection(db, 'stockTransfers'));
      batch.set(
        trfRef,
        stripUndefined({
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
          transferNumber: trfNo,
          date: today,
          fromBranch,
          toBranch,
          productId: product.id,
          sku: product.sku,
          productName: product.name,
          unit: product.unit,
          qty,
          transferredBy: ctx.user.displayName || ctx.user.email || 'Manager',
          note: note?.trim() || undefined,
          status: 'Completed',
        })
      );
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Stock transfer',
        trfNo,
        `Moved ${qty} ${product.unit} of ${product.sku} from ${fromBranch} to ${toBranch}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `stockTransfers/${trfRef.id}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const unpackBulkStock = useCallback(
    async (params: {
      product: Product;
      branch: string;
      packsToOpen: number;
      packSize: number;
      bulkUnit: string;
    }): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const { product, branch, packsToOpen, packSize, bulkUnit } = params;
      if (packsToOpen <= 0 || packSize <= 1) return false;
      const addedRetailUnits = Number((packsToOpen * packSize).toFixed(2));
      const cur = product.branchStock[branch] || 0;
      const nextQty = Number((cur + addedRetailUnits).toFixed(2));
      const batch = writeBatch(db);
      batch.update(doc(db, 'products', product.id), {
        branchStock: { ...product.branchStock, [branch]: nextQty },
        packSize,
        bulkUnit,
        updatedAt: new Date().toISOString(),
      });
      const adjRef = doc(collection(db, 'stockAdjustments'));
      batch.set(adjRef, {
        orgId: ctx.orgId,
        ownerId: ctx.user.uid,
        date: new Date().toISOString().slice(0, 10),
        branch,
        productId: product.id,
        sku: product.sku,
        productName: product.name,
        unit: product.unit,
        previousQty: cur,
        countedQty: nextQty,
        deltaQty: addedRetailUnits,
        valueImpact: Number((addedRetailUnits * product.costPrice).toFixed(2)),
        reason: `Unpacked ${packsToOpen} ${bulkUnit} × ${packSize} ${product.unit}`,
        adjustedBy: ctx.user.displayName || ctx.user.email || 'Manager',
      });
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Unpacked bulk stock',
        product.sku,
        `Added +${addedRetailUnits} ${product.unit} (${packsToOpen} ${bulkUnit}) in ${branch}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `products/${product.id}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const saveChartAccount = useCallback(
    async (
      account: Omit<ChartAccount, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        if (existingId) {
          await updateDoc(
            doc(db, 'chartAccounts', existingId),
            stripUndefined({ ...account })
          );
        } else {
          const ref = doc(collection(db, 'chartAccounts'));
          await setDoc(
            ref,
            stripUndefined({
              ...account,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `chartAccounts/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const convertQuoteToInvoice = useCallback(
    async (
      quote: TradeDocument,
      paymentMethod: Sale['paymentMethod'] = 'Contractor Credit',
      contractorId?: string
    ): Promise<string | null> => {
      const today = new Date().toISOString().slice(0, 10);
      if (isDateLocked(today)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return null;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return null;
      const invNo = `INV-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
      const batch = writeBatch(db);
      const saleRef = doc(collection(db, 'sales'));

      let costTotal = 0;
      const saleItems = quote.items.map((it) => {
        const prod = products.find((p) => p.id === it.productId);
        const cPrice = prod?.costPrice ?? Number((it.unitPrice * 0.72).toFixed(2));
        costTotal += cPrice * it.qty;
        if (prod) {
          const cur = prod.branchStock[quote.branch] || 0;
          batch.update(doc(db, 'products', prod.id), {
            branchStock: {
              ...prod.branchStock,
              [quote.branch]: Math.max(0, Number((cur - it.qty).toFixed(2))),
            },
            updatedAt: new Date().toISOString(),
          });
        }
        return {
          productId: it.productId || it.sku || it.name,
          sku: it.sku || 'QT-ITEM',
          name: it.name,
          category: prod?.category || 'Hardware & Tools',
          unit: it.unit,
          qty: it.qty,
          unitPrice: it.unitPrice,
          costPrice: cPrice,
          lineTotal: it.lineTotal,
        };
      });

      const matchedCtr =
        (contractorId && contractors.find((c) => c.id === contractorId)) ||
        contractors.find(
          (c) =>
            c.companyName.toLowerCase() === quote.customerName.toLowerCase()
        );

      batch.set(
        saleRef,
        stripUndefined({
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
          invoiceNumber: invNo,
          date: today,
          branch: quote.branch,
          customerName: quote.customerName,
          customerPhone: quote.customerPhone,
          contractorId: matchedCtr?.id,
          servedBy: ctx.user.displayName || ctx.user.email || 'Backoffice',
          paymentMethod,
          currency: 'USD',
          items: saleItems,
          subtotal: quote.subtotal,
          vatAmount: quote.vatAmount,
          total: quote.total,
          costTotal: Number(costTotal.toFixed(2)),
          status: paymentMethod === 'Contractor Credit' ? 'On Credit' : 'Paid',
        })
      );

      batch.update(doc(db, 'documents', quote.id), { status: 'Accepted' });

      if (paymentMethod === 'Contractor Credit' && matchedCtr) {
        batch.update(doc(db, 'contractors', matchedCtr.id), {
          currentBalance: Number(
            (matchedCtr.currentBalance + quote.total).toFixed(2)
          ),
          lastActivityDate: today,
        });
      }

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Converted quote to invoice',
        invNo,
        `${quote.docNumber} → ${invNo} for ${quote.customerName} ($${quote.total.toFixed(2)})`
      );
      try {
        await batch.commit();
        return invNo;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `sales/${saleRef.id}`);
      }
    },
    [ensureActiveOrg, products, contractors, isDateLocked, settings.lockDate]
  );

  const convertPoToBill = useCallback(
    async (po: PurchaseOrder): Promise<string | null> => {
      const today = new Date().toISOString().slice(0, 10);
      if (isDateLocked(today)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return null;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return null;
      const billNo = `BILL-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
      const dueDate = new Date(Date.now() + 30 * 86400000)
        .toISOString()
        .slice(0, 10);
      const inputVat = Number(
        (po.totalCost - po.totalCost / (1 + (settings.vatRate || 0) / 100)).toFixed(2)
      );

      const batch = writeBatch(db);
      const billRef = doc(collection(db, 'bills'));
      batch.set(
        billRef,
        stripUndefined({
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
          billNumber: billNo,
          vendorName: po.supplierName,
          billDate: today,
          dueDate,
          branch: po.branch,
          reference: po.poNumber,
          description: `Supplier bill for ${po.poNumber} (${po.items.length} line items)`,
          vatAmount: inputVat,
          total: po.totalCost,
          balanceDue: po.totalCost,
          status: 'Open',
        })
      );
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Converted PO to bill',
        billNo,
        `${po.poNumber} (${po.supplierName}) → ${billNo} ($${po.totalCost.toFixed(2)})`
      );
      try {
        await batch.commit();
        return billNo;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `bills/${billRef.id}`);
      }
    },
    [ensureActiveOrg, isDateLocked, settings.lockDate, settings.vatRate]
  );

  const recordInvoicePayment = useCallback(
    async (params: {
      sale: Sale;
      amount: number;
      method: string;
      reference?: string;
      bankAccountId?: string;
    }): Promise<boolean> => {
      const today = new Date().toISOString().slice(0, 10);
      if (isDateLocked(today)) {
        setSyncError(`Books are locked up to ${settings.lockDate}.`);
        return false;
      }
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const { sale, amount, method, reference, bankAccountId } = params;
      if (amount <= 0) return false;
      const pmtNo = `PMT-IN-${Math.floor(1000 + Math.random() * 9000)}`;
      const batch = writeBatch(db);
      const pmtRef = doc(collection(db, 'payments'));
      batch.set(
        pmtRef,
        stripUndefined({
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
          paymentNumber: pmtNo,
          direction: 'received',
          date: today,
          partyName: sale.customerName,
          partyId: sale.contractorId,
          documentId: sale.id,
          documentNumber: sale.invoiceNumber,
          method,
          reference: reference?.trim() || sale.invoiceNumber,
          amount,
        })
      );

      batch.update(doc(db, 'sales', sale.id), {
        status: amount >= sale.total - 0.01 ? 'Paid' : 'Partial',
      });

      if (sale.contractorId) {
        const ctr = contractors.find((c) => c.id === sale.contractorId);
        if (ctr) {
          const nextBal = Math.max(
            0,
            Number((ctr.currentBalance - amount).toFixed(2))
          );
          batch.update(doc(db, 'contractors', ctr.id), {
            currentBalance: nextBal,
            lastActivityDate: today,
            payments: [
              {
                id: pmtRef.id,
                date: today,
                amount,
                method,
                reference: reference?.trim() || pmtNo,
              },
              ...(ctr.payments || []),
            ],
          });
        }
      }

      if (bankAccountId) {
        const acc = bankAccounts.find((a) => a.id === bankAccountId);
        if (acc) {
          batch.update(doc(db, 'bankAccounts', acc.id), {
            currentBalance: Number((acc.currentBalance + amount).toFixed(2)),
          });
          const btxRef = doc(collection(db, 'bankTransactions'));
          batch.set(
            btxRef,
            stripUndefined({
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
              txNumber: `BTX-${Math.floor(1000 + Math.random() * 9000)}`,
              date: today,
              type: 'Deposit',
              accountId: acc.id,
              accountName: acc.accountName,
              amount,
              currency: acc.currency,
              reference: pmtNo,
              description: `Customer payment ${pmtNo} (${sale.invoiceNumber})`,
              reconciled: false,
            })
          );
        }
      }

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Invoice payment',
        pmtNo,
        `${sale.invoiceNumber} (${sale.customerName}) — $${amount.toFixed(2)} via ${method}`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `payments/${pmtRef.id}`);
      }
    },
    [ensureActiveOrg, contractors, bankAccounts, isDateLocked, settings.lockDate]
  );

  const approveRfqAndCreateStock = useCallback(
    async (params: {
      customerName: string;
      customerPhone?: string;
      projectTitle: string;
      branch: string;
      outputType: 'quotation' | 'boq';
      newStockItems: Array<{
        sku: string;
        name: string;
        category: Product['category'];
        unit: Product['unit'];
        costPrice: number;
        sellingPrice: number;
      }>;
      quoteLines: Array<{
        productId?: string;
        sku: string;
        name: string;
        unit: Product['unit'];
        qty: number;
        unitPrice: number;
        isNewStock?: boolean;
      }>;
    }): Promise<string | null> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return null;
      const batch = writeBatch(db);
      const today = new Date().toISOString().slice(0, 10);

      const createdSkuToId: Record<string, string> = {};
      for (const item of params.newStockItems) {
        const pRef = doc(collection(db, 'products'));
        createdSkuToId[item.sku] = pRef.id;
        const initialStock: Record<string, number> = {};
        for (const br of settings.branches) initialStock[br] = 0;
        batch.set(
          pRef,
          stripUndefined({
            orgId: ctx.orgId,
            ownerId: ctx.user.uid,
            sku: item.sku,
            name: item.name,
            category: item.category,
            unit: item.unit,
            costPrice: item.costPrice,
            sellingPrice: item.sellingPrice,
            reorderLevel: 10,
            supplierName: 'Customer Approved Request',
            branchStock: initialStock,
            updatedAt: new Date().toISOString(),
          })
        );
      }

      const subtotal = Number(
        params.quoteLines
          .reduce((s, l) => s + l.qty * l.unitPrice, 0)
          .toFixed(2)
      );
      const vatAmount = Number(
        ((subtotal * (settings.vatRate || 0)) / 100).toFixed(2)
      );
      const grandTotal = Number((subtotal + vatAmount).toFixed(2));

      let createdDocNo = '';
      if (params.outputType === 'quotation') {
        createdDocNo = `QT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
        const docRef = doc(collection(db, 'documents'));
        batch.set(
          docRef,
          stripUndefined({
            orgId: ctx.orgId,
            ownerId: ctx.user.uid,
            docNumber: createdDocNo,
            docType: 'quotation',
            date: today,
            validUntil: new Date(Date.now() + 14 * 86400000)
              .toISOString()
              .slice(0, 10),
            customerName: params.customerName,
            customerPhone: params.customerPhone,
            siteAddress: params.projectTitle || 'Customer Site',
            branch: params.branch,
            status: 'Sent',
            items: params.quoteLines.map((l) => ({
              productId:
                l.productId || createdSkuToId[l.sku] || l.sku,
              sku: l.sku,
              name: l.name,
              unit: l.unit,
              qty: l.qty,
              unitPrice: l.unitPrice,
              lineTotal: Number((l.qty * l.unitPrice).toFixed(2)),
            })),
            subtotal,
            vatAmount,
            total: grandTotal,
          })
        );
      } else {
        createdDocNo = `BOQ-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
        const boqRef = doc(collection(db, 'boqs'));
        batch.set(
          boqRef,
          stripUndefined({
            orgId: ctx.orgId,
            ownerId: ctx.user.uid,
            boqNumber: createdDocNo,
            projectTitle: params.projectTitle || 'Uploaded BOQ Project',
            clientName: params.customerName,
            siteLocation: params.branch,
            status: 'Approved',
            contingencyPct: 5,
            vatRate: settings.vatRate,
            sections: [
              {
                id: 'sec-uploaded',
                title: 'Matched & Approved Materials',
                items: params.quoteLines.map((l, idx) => ({
                  id: `item-${idx + 1}`,
                  productId: l.productId || createdSkuToId[l.sku],
                  sku: l.sku,
                  description: l.name,
                  unit: l.unit,
                  quantity: l.qty,
                  wastagePct: 0,
                  unitRate: l.unitPrice,
                  costRate: Number((l.unitPrice * 0.72).toFixed(2)),
                })),
              },
            ],
            subtotal,
            contingencyAmount: Number((subtotal * 0.05).toFixed(2)),
            vatAmount,
            grandTotal: Number((subtotal * 1.05 + vatAmount).toFixed(2)),
            createdAt: today,
            updatedAt: today,
          })
        );
      }

      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'RFQ / BOQ matched',
        createdDocNo,
        `Created ${createdDocNo} (${params.quoteLines.length} lines, +${params.newStockItems.length} new stock items)`
      );

      try {
        await batch.commit();
        return createdDocNo;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'rfq_matcher_batch');
      }
    },
    [ensureActiveOrg, settings.branches, settings.vatRate]
  );

  const saveAttendance = useCallback(
    async (
      rec: Omit<AttendanceRecord, 'ownerId' | 'orgId' | 'id'>,
      existingId?: string
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      try {
        const docId = existingId || `${ctx.orgId.slice(0, 8)}_${rec.date}_${rec.employeeId}`;
        if (existingId) {
          await updateDoc(
            doc(db, 'attendance', existingId),
            stripUndefined({ ...rec })
          );
        } else {
          await setDoc(
            doc(db, 'attendance', docId),
            stripUndefined({
              ...rec,
              orgId: ctx.orgId,
              ownerId: ctx.user.uid,
            })
          );
        }
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `attendance/${existingId || 'new'}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const saveStaffAdvance = useCallback(
    async (
      adv: Omit<StaffAdvance, 'ownerId' | 'orgId' | 'id'>
    ): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx) return false;
      const batch = writeBatch(db);
      const ref = doc(collection(db, 'staffAdvances'));
      batch.set(
        ref,
        stripUndefined({
          ...adv,
          orgId: ctx.orgId,
          ownerId: ctx.user.uid,
        })
      );
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        adv.kind,
        adv.advanceNumber,
        `${adv.employeeName} — $${adv.amount.toFixed(2)} (${adv.reason})`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `staffAdvances/${ref.id}`
        );
      }
    },
    [ensureActiveOrg]
  );

  const repayStaffAdvance = useCallback(
    async (adv: StaffAdvance, repaymentAmount: number): Promise<boolean> => {
      const ctx = await ensureActiveOrg();
      if (!ctx || repaymentAmount <= 0) return false;
      const nextBal = Math.max(
        0,
        Number((adv.balanceRemaining - repaymentAmount).toFixed(2))
      );
      const batch = writeBatch(db);
      batch.update(doc(db, 'staffAdvances', adv.id), {
        balanceRemaining: nextBal,
        status: nextBal <= 0.01 ? 'Repaid' : 'Open',
      });
      appendAudit(
        batch,
        ctx.orgId,
        ctx.user,
        'Advance repayment',
        adv.advanceNumber,
        `${adv.employeeName} repaid $${repaymentAmount.toFixed(2)} (remaining $${nextBal.toFixed(2)})`
      );
      try {
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `staffAdvances/${adv.id}`
        );
      }
    },
    [ensureActiveOrg]
  );

  return {
    user,
    authReady,
    isPreview,
    isOnline,
    syncError,
    setSyncError,
    needsExternalBrowser,
    seeding,
    organizations,
    pendingInvites,
    activeOrg,
    activeOrgId,
    setActiveOrgId,
    currentRole,
    previewRole,
    setPreviewRole,
    settings,
    products,
    sales,
    boqs,
    contractors,
    suppliers,
    purchaseOrders,
    documents,
    shifts,
    expenses,
    journals,
    stockAdjustments,
    activityLogs,
    employees,
    payRuns,
    bills,
    creditNotes,
    payments,
    recurringTemplates,
    bankAccounts,
    bankTransactions,
    stockTransfers,
    chartAccounts,
    attendance,
    staffAdvances,
    ensureAuthenticated,
    createOrganization,
    acceptInvitation,
    inviteMember,
    updateMemberRole,
    seedSampleData,
    saveSettings,
    saveProduct,
    deleteProduct,
    recordSale,
    voidOrReturnSale,
    saveBoq,
    deleteBoq,
    saveContractor,
    saveSupplier,
    savePurchaseOrder,
    receivePurchaseOrder,
    saveTradeDocument,
    updateTradeDocumentStatus,
    saveShift,
    saveExpense,
    saveJournal,
    recordStockAdjustment,
    saveEmployee,
    deleteEmployee,
    runPayroll,
    saveBill,
    saveCreditNote,
    applyCreditNote,
    recordPayment,
    saveRecurringTemplate,
    runRecurringTemplate,
    saveBankAccount,
    recordBankTransaction,
    toggleBankReconciled,
    transferStock,
    unpackBulkStock,
    saveChartAccount,
    convertQuoteToInvoice,
    convertPoToBill,
    recordInvoicePayment,
    approveRfqAndCreateStock,
    saveAttendance,
    saveStaffAdvance,
    repayStaffAdvance,
    bulkImportRecords,
  };
}
