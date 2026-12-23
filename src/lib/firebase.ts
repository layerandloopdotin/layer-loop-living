import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import type {
  AdminAlertSettings,
  AdminNotificationRecord,
  OrderAddress,
  OrderRecord,
} from "@/lib/account";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let _app: FirebaseApp | undefined;
let _auth: Auth | undefined;
let _db: Firestore | undefined;
let _connectionTested = false;

function hasValidConfig(): boolean {
  return Boolean(
    firebaseConfig?.projectId &&
      firebaseConfig.projectId !== "remixed-project-id" &&
      firebaseConfig.apiKey &&
      firebaseConfig.firestoreDatabaseId,
  );
}

function ensureClient(): { app: FirebaseApp; auth: Auth; db: Firestore } | null {
  if (typeof window === "undefined" || !hasValidConfig()) return null;
  if (!_app) {
    _app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    _auth = getAuth(_app);
    _db = getFirestore(_app, firebaseConfig.firestoreDatabaseId);
    if (!_connectionTested) {
      _connectionTested = true;
      void testConnection(_db);
    }
  }
  return { app: _app, auth: _auth!, db: _db! };
}

async function testConnection(db: Firestore) {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

export function getFirebaseAuth(): Auth | null {
  return ensureClient()?.auth ?? null;
}

export function getFirebaseDb(): Firestore | null {
  return ensureClient()?.db ?? null;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = getFirebaseAuth()?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function waitForFirebaseAuth(): Promise<User | null> {
  const auth = getFirebaseAuth();
  if (!auth) return Promise.resolve(null);
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const user = await waitForFirebaseAuth();
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

async function syncSignedInUserProfile(user: User, db: Firestore) {
  if (!user.email || !user.emailVerified) return;
  const path = `users/${user.uid}`;
  try {
    await setDoc(
      doc(db, "users", user.uid),
      {
        uid: user.uid,
        email: user.email,
        ...(user.displayName ? { displayName: user.displayName.slice(0, 120) } : {}),
        ...(user.photoURL ? { photoUrl: user.photoURL.slice(0, 500) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    // Non-fatal on update if createdAt was already written; surface real permission errors via structured log.
    try {
      await setDoc(
        doc(db, "users", user.uid),
        {
          email: user.email,
          ...(user.displayName ? { displayName: user.displayName.slice(0, 120) } : {}),
          ...(user.photoURL ? { photoUrl: user.photoURL.slice(0, 500) } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (innerErr) {
      handleFirestoreError(innerErr ?? error, OperationType.WRITE, path);
    }
  }
}

export async function signInWithGooglePopup(): Promise<User> {
  const ctx = ensureClient();
  if (!ctx) {
    throw new Error("Google sign-in isn't configured in this environment.");
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(ctx.auth, provider);
  await syncSignedInUserProfile(cred.user, ctx.db).catch(() => {});
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth);
}

function cleanFirestoreAddress(addr: OrderAddress | null | undefined): OrderAddress {
  return {
    label: (addr?.label || "Address").slice(0, 30),
    name: String(addr?.name ?? "").slice(0, 80),
    phone: String(addr?.phone ?? "").slice(0, 20),
    line1: String(addr?.line1 ?? "").slice(0, 160),
    line2: String(addr?.line2 ?? "").slice(0, 160),
    city: String(addr?.city ?? "").slice(0, 60),
    state: String(addr?.state ?? "").slice(0, 60),
    pin: String(addr?.pin ?? "").slice(0, 6),
    ...(addr?.gstin ? { gstin: addr.gstin.slice(0, 20) } : {}),
  };
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === "string" && val) return val;
  return new Date().toISOString();
}

function mapDocToOrderRecord(raw: Record<string, unknown>, id: string): OrderRecord {
  const shipping = (raw["shippingAddress"] ?? null) as OrderAddress | null;
  const billing = (raw["billingAddress"] ?? shipping) as OrderAddress | null;
  return {
    id,
    number: String(raw["number"] ?? ""),
    user_id: String(raw["userId"] ?? ""),
    customer_email: String(raw["customerEmail"] ?? ""),
    customer_name: String(raw["customerName"] ?? shipping?.name ?? ""),
    customer_phone: String(raw["customerPhone"] ?? shipping?.phone ?? ""),
    items: Array.isArray(raw["items"]) ? (raw["items"] as OrderRecord["items"]) : [],
    address: shipping,
    billing_address: billing,
    billing_same_as_shipping: Boolean(raw["billingSameAsShipping"] ?? true),
    subtotal: Number(raw["subtotal"] ?? 0),
    discount: Number(raw["discount"] ?? 0),
    shipping: Number(raw["shipping"] ?? 0),
    total: Number(raw["total"] ?? 0),
    coupon_code: typeof raw["couponCode"] === "string" ? raw["couponCode"] : null,
    payment_label: typeof raw["paymentMethod"] === "string" ? raw["paymentMethod"] : null,
    payment_status:
      raw["paymentStatus"] === "paid" ||
      raw["paymentStatus"] === "cod_pending" ||
      raw["paymentStatus"] === "awaiting_payment"
        ? raw["paymentStatus"]
        : "cod_pending",
    whatsapp_opt_in: Boolean(raw["whatsappOptIn"]),
    status: String(raw["status"] ?? "in_production"),
    confirmed_at: typeof raw["confirmedAt"] === "string" ? raw["confirmedAt"] : null,
    courier: typeof raw["courier"] === "string" ? raw["courier"] : null,
    awb: typeof raw["awb"] === "string" ? raw["awb"] : null,
    invoice_url: typeof raw["invoiceUrl"] === "string" ? raw["invoiceUrl"] : null,
    note: typeof raw["note"] === "string" ? raw["note"] : null,
    created_at: tsToIso(raw["createdAt"]),
    updated_at: tsToIso(raw["updatedAt"]),
  };
}

/**
 * Atomically writes an order + unread admin notification to Cloud Firestore when the customer
 * is signed in with a verified Google/Firebase account.
 */
export async function persistOrderToFirestore(order: OrderRecord): Promise<boolean> {
  const ctx = ensureClient();
  const user = ctx?.auth.currentUser;
  if (!ctx || !user || !user.emailVerified) return false;

  const orderId = order.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  const notifId = `notif-${orderId}`.slice(0, 128);
  const path = `orders/${orderId}`;

  try {
    const batch = writeBatch(ctx.db);
    const shippingAddress = cleanFirestoreAddress(order.address);
    const billingAddress = cleanFirestoreAddress(
      order.billing_same_as_shipping ? order.address : order.billing_address,
    );

    batch.set(doc(ctx.db, "orders", orderId), {
      id: orderId,
      number: order.number.slice(0, 40),
      userId: user.uid,
      customerEmail: order.customer_email.slice(0, 255),
      customerName: order.customer_name.slice(0, 100),
      customerPhone: order.customer_phone.slice(0, 20),
      items: order.items.slice(0, 25).map((it) => ({
        slug: it.slug.slice(0, 120),
        name: it.name.slice(0, 160),
        qty: it.qty,
        price: it.price,
        ...(it.colour ? { colour: it.colour.slice(0, 80) } : {}),
        ...(it.variant ? { variant: it.variant.slice(0, 120) } : {}),
        ...(it.engraving ? { engraving: it.engraving } : {}),
        ...(it.image ? { image: it.image.slice(0, 500) } : {}),
      })),
      shippingAddress,
      billingAddress,
      billingSameAsShipping: order.billing_same_as_shipping,
      subtotal: order.subtotal,
      discount: order.discount,
      shipping: order.shipping,
      total: order.total,
      ...(order.coupon_code ? { couponCode: order.coupon_code.slice(0, 40) } : {}),
      paymentMethod: (order.payment_label ?? "Cash on delivery (COD)").slice(0, 60),
      paymentStatus: order.payment_status,
      whatsappOptIn: order.whatsapp_opt_in,
      status: "in_production",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const summaryText = order.items
      .map((i) => `${i.name}${i.colour ? ` (${i.colour})` : ""}${i.variant ? ` [${i.variant}]` : ""} × ${i.qty}`)
      .join(", ")
      .slice(0, 490);

    batch.set(doc(ctx.db, "adminNotifications", notifId), {
      id: notifId,
      kind: "order",
      orderId,
      orderNumber: order.number.slice(0, 40),
      title: `New order #${order.number} · ${order.customer_name}`.slice(0, 200),
      summary: summaryText,
      customerName: order.customer_name.slice(0, 100),
      customerPhone: order.customer_phone.slice(0, 20),
      total: order.total,
      read: false,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAdminOrdersFromFirestore(): Promise<OrderRecord[]> {
  const ctx = ensureClient();
  const user = ctx?.auth.currentUser;
  if (!ctx || !user || !user.emailVerified) return [];
  try {
    const q = query(collection(ctx.db, "orders"), orderBy("createdAt", "desc"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToOrderRecord(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, "orders");
  }
}

export async function fetchMyOrdersFromFirestore(): Promise<OrderRecord[]> {
  const ctx = ensureClient();
  const user = ctx?.auth.currentUser;
  if (!ctx || !user || !user.emailVerified) return [];
  try {
    const q = query(
      collection(ctx.db, "orders"),
      where("userId", "==", user.uid),
      orderBy("createdAt", "desc"),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToOrderRecord(d.data(), d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, "orders");
  }
}

export async function updateOrderInFirestore(
  id: string,
  patch: Partial<
    Pick<OrderRecord, "status" | "confirmed_at" | "courier" | "awb" | "invoice_url" | "note" | "payment_status">
  >,
): Promise<void> {
  const ctx = ensureClient();
  const user = ctx?.auth.currentUser;
  if (!ctx || !user || !user.emailVerified) return;
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  const ref = doc(ctx.db, "orders", cleanId);
  const snap = await getDoc(ref).catch(() => null);
  if (!snap || !snap.exists()) return;
  const next: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.status !== undefined) next["status"] = patch.status;
  if (patch.payment_status !== undefined) next["paymentStatus"] = patch.payment_status;
  if (patch.confirmed_at !== undefined && patch.confirmed_at) next["confirmedAt"] = patch.confirmed_at;
  if (patch.courier !== undefined && patch.courier) next["courier"] = patch.courier.slice(0, 80);
  if (patch.awb !== undefined && patch.awb) next["awb"] = patch.awb.slice(0, 80);
  if (patch.invoice_url !== undefined && patch.invoice_url)
    next["invoiceUrl"] = patch.invoice_url.slice(0, 500);
  if (patch.note !== undefined && patch.note) next["note"] = patch.note.slice(0, 500);
  try {
    await updateDoc(ref, next);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${cleanId}`);
  }
}

export function subscribeAdminNotificationsFromFirestore(
  onData: (rows: AdminNotificationRecord[]) => void,
): () => void {
  const ctx = ensureClient();
  const user = ctx?.auth.currentUser;
  if (!ctx || !user || !user.emailVerified) return () => {};
  const q = query(
    collection(ctx.db, "adminNotifications"),
    where("kind", "in", ["order", "custom"]),
    orderBy("createdAt", "desc"),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: AdminNotificationRecord[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          kind: raw["kind"] === "custom" ? "custom" : "order",
          ref_id: String(raw["orderId"] ?? ""),
          order_number: String(raw["orderNumber"] ?? ""),
          title: String(raw["title"] ?? "New order"),
          summary: typeof raw["summary"] === "string" ? raw["summary"] : "",
          customer_name: typeof raw["customerName"] === "string" ? raw["customerName"] : "",
          customer_phone: typeof raw["customerPhone"] === "string" ? raw["customerPhone"] : "",
          total: typeof raw["total"] === "number" ? raw["total"] : 0,
          read_at: raw["read"] ? tsToIso(raw["readAt"] ?? raw["updatedAt"]) : null,
          sent_at: null,
          created_at: tsToIso(raw["createdAt"]),
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, "adminNotifications");
    },
  );
}

export async function markFirestoreNotificationsRead(): Promise<void> {
  const ctx = ensureClient();
  const user = ctx?.auth.currentUser;
  if (!ctx || !user || !user.emailVerified) return;
  try {
    const q = query(
      collection(ctx.db, "adminNotifications"),
      where("kind", "in", ["order", "custom"]),
      where("read", "==", false),
      limit(50),
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(ctx.db);
    for (const d of snap.docs) {
      batch.update(d.ref, {
        read: true,
        readAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, "adminNotifications");
  }
}

export async function saveAdminAlertSettingsToFirestore(
  settings: Omit<AdminAlertSettings, "updated_at">,
): Promise<void> {
  const ctx = ensureClient();
  const user = ctx?.auth.currentUser;
  if (!ctx || !user || !user.emailVerified) return;
  try {
    await setDoc(doc(ctx.db, "adminSettings", "alerts"), {
      notifyEmail: settings.notify_email.slice(0, 255),
      notifyWhatsapp: settings.notify_whatsapp.slice(0, 20),
      emailOn: settings.email_on,
      whatsappOn: settings.whatsapp_on,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, "adminSettings/alerts");
  }
}
