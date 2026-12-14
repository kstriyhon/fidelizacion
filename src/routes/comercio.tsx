import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import {
  Stamp,
  Plus,
  Gift,
  Copy,
  Store,
  ArrowLeft,
  LogOut,
  BellRing,
  Send,
  Megaphone,
  ImagePlus,
  ScanLine,
  MapPin,
  MessageCircle,
  MoreVertical,
  ChevronDown,
  Minus,
  Pencil,
  Trash2,
  Settings,
} from "lucide-react";

import { useSession, signOut, getAccessToken } from "@/lib/auth";
import { getBusinessSession } from "@/lib/businessSession";
import { normalizarLogo } from "@/lib/logoImagen";
import { computeMetrics, isInactiveMember, isNewMember } from "@/lib/metrics";
import type { Business, Member, Program } from "@/lib/data";
import {
  addStampFn,
  redeemRewardFn,
  sendMemberMessageFn,
  updateMemberFn,
  deleteMemberFn,
  broadcastFn,
  createBusinessFn,
  updateProgramFn,
  updateStampMessageFn,
  updateWelcomeMessageFn,
  getMyDashboardFn,
  uploadLogoFn,
  setBusinessLocationFn,
  createProgramFn,
  updateBusinessCredentialsFn,
  getMemberHistoryFn,
  removeStampFn,
  type SwitchableBusiness,
  type PlanUsage,
  type StampEvent,
} from "@/lib/loyaltyActions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LoyaltyCard } from "@/components/LoyaltyCard";

export const Route = createFileRoute("/comercio")({
  component: ComercioPanel,
});

function ComercioPanel() {
  const session = useSession();
  const navigate = useNavigate();
  const search = useSearch({ from: "/comercio" });
  const [business, setBusiness] = useState<Business | null>(null);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [switchable, setSwitchable] = useState<SwitchableBusiness[]>([]);
  const [planUsage, setPlanUsage] = useState<PlanUsage | null>(null);
  const [loading, setLoading] = useState(true);

  // Sesión de negocio (/p/{slug}). Se lee una vez: no cambia durante la vida
  // del componente, y releerla en cada render provocaría recargas en bucle.
  const businessSession = useMemo(() => getBusinessSession(), []);

  const programParam = (search as { program?: string }).program;
  const businessParam = (search as { business?: string }).business;
  // Plan elegido en /planes. Viaja por la URL hasta el alta; el servidor lo
  // vuelve a validar contra la BD, así que aquí es solo comodidad.
  const planParam = (search as { plan?: string }).plan;

  // Con sesión de negocio se muestra el usuario; si no, el email de Supabase.
  const email = businessSession ? businessSession.username : (session?.user.email ?? "");

  // Se considera autenticado con CUALQUIERA de las dos sesiones. Antes solo
  // contaba la de Supabase, así que el cliente de /p/{slug} entraba con sus
  // credenciales correctas y acto seguido rebotaba al login de admin.
  const authed = Boolean(businessSession) || Boolean(session);
  const authPending = !businessSession && session === undefined;

  useEffect(() => {
    if (businessSession) return;
    if (session === null) {
      // Se arrastra el plan elegido en /planes hasta el login. Sin esto, quien
      // llega desde la página de precios sin cuenta pierde su elección al
      // rebotar, y acaba con el plan más barato sin enterarse.
      navigate({ to: "/login", search: planParam ? { plan: planParam, nuevo: true } : {} });
    }
  }, [session, businessSession, navigate, planParam]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      // Con sesión de negocio no se manda businessId: el negocio lo decide el
      // token firmado. El servidor lo ignora igualmente, pero mandarlo daría a
      // entender que la URL elige negocio, y no es así.
      const res = await getMyDashboardFn({
        data: { token, businessId: businessSession ? undefined : businessParam },
      });
      setBusiness(res.business);
      setPrograms(res.programs);
      setMembers(res.members);
      setSwitchable(res.switchable);
      setPlanUsage(res.planUsage);
      // Si hay parámetro ?program=, usa ese; sino el primero
      const targetProgramId =
        programParam && res.programs.some((p) => p.id === programParam)
          ? programParam
          : (res.programs[0]?.id ?? null);
      setSelectedProgramId(targetProgramId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [programParam, businessParam, businessSession]);

  useEffect(() => {
    if (authed) load();
  }, [authed, load]);

  // Un hotel no da sellos: su panel es otro. El desvío se hace aquí y no en el
  // login porque la vertical solo se sabe tras cargar el negocio, y así el
  // cliente de hotel entra por la misma puerta que los demás.
  useEffect(() => {
    if (business?.vertical === "hotel") {
      navigate({ to: "/hotel", search: businessParam ? { business: businessParam } : {} });
    }
  }, [business, businessParam, navigate]);

  if (authPending || (authed && loading)) {
    return (
      <div className="grid min-h-screen place-items-center text-muted-foreground">Cargando…</div>
    );
  }
  if (!authed) {
    return (
      <div className="grid min-h-screen place-items-center text-muted-foreground">
        Redirigiendo…
      </div>
    );
  }

  if (!business) {
    // El onboarding crea un negocio nuevo, y eso solo lo puede hacer el dueño de
    // la plataforma. Un cliente que llega por /p/{slug} y no encuentra su
    // negocio es que se lo borraron o su sesión quedó huérfana: se le dice, en
    // vez de ofrecerle crear uno que no podría.
    if (businessSession) {
      return (
        <div className="grid min-h-screen place-items-center px-6 text-center">
          <div className="max-w-sm">
            <p className="font-medium">No encontramos tu negocio</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Puede que tu sesión haya caducado. Vuelve a entrar y, si sigue igual, avisa a quien
              administra tu programa de fidelización.
            </p>
            <Button
              className="mt-4"
              onClick={() => void signOut().then(() => navigate({ to: "/" }))}
            >
              Volver a entrar
            </Button>
          </div>
        </div>
      );
    }
    return <Onboarding email={email} onCreated={load} planId={planParam} />;
  }

  return (
    <Dashboard
      business={business}
      programs={programs}
      selectedProgramId={selectedProgramId}
      onSelectProgram={setSelectedProgramId}
      members={members}
      email={email}
      reload={load}
      planUsage={planUsage}
      canManagePrograms={!businessSession}
      switchable={switchable}
      onSwitchBusiness={(id) =>
        // Se quita ?program= al cambiar: los programas son de cada negocio, y
        // arrastrar el del anterior dejaría seleccionado uno que no existe aquí.
        navigate({ to: "/comercio", search: { business: id } })
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Onboarding: crear comercio + primer programa
// ---------------------------------------------------------------------------
export function Onboarding({
  email,
  onCreated,
  planId,
  permitirHotel = false,
}: {
  email: string;
  onCreated: () => void;
  /** Plan elegido en /planes. Sin él, el servidor asigna el más barato. */
  planId?: string;
  /** Solo la consola de admin: permite elegir vertical hotel. */
  permitirHotel?: boolean;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#7c3aed");
  const [programName, setProgramName] = useState("Tarjeta de sellos");
  const [required, setRequired] = useState(10);
  const [reward, setReward] = useState("Un producto gratis");
  const [vertical, setVertical] = useState<"fidelizacion" | "hotel">("fidelizacion");
  const [saving, setSaving] = useState(false);
  const esHotel = permitirHotel && vertical === "hotel";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return toast.error("Escribe el nombre del negocio");
    setSaving(true);
    try {
      const token = await getAccessToken();
      await createBusinessFn({
        data: {
          token,
          name: name.trim(),
          brand_color: color,
          programName: esHotel ? "Estancias" : programName.trim() || "Tarjeta de sellos",
          stamps_required: esHotel ? 10 : required,
          reward_description: esHotel
            ? "Beneficio de fidelización"
            : reward.trim() || "Un producto gratis",
          planId,
          vertical,
        },
      });
      toast.success("¡Negocio creado!");
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-background px-6 py-10">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <ArrowLeft className="h-4 w-4" /> Inicio
          </Link>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="hidden sm:inline">{email}</span>
            <Button variant="ghost" size="sm" onClick={() => signOut()} className="gap-1">
              <LogOut className="h-4 w-4" /> Salir
            </Button>
          </div>
        </div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Store className="h-6 w-6 text-primary" /> Crea tu tarjeta de fidelización
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configura tu negocio y tu programa de sellos en un minuto.
        </p>

        <form onSubmit={submit} className="mt-6 grid gap-4">
          <div className="grid gap-1.5">
            <Label>Nombre del negocio</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Panadería La Espiga"
            />
          </div>
          {permitirHotel ? (
            <div className="grid gap-1.5">
              <Label>Tipo de negocio</Label>
              <select
                value={vertical}
                onChange={(e) => setVertical(e.target.value as "fidelizacion" | "hotel")}
                className="h-10 rounded-md border bg-background px-3 text-sm"
              >
                <option value="fidelizacion">Sellos (tarjeta de fidelización)</option>
                <option value="hotel">Hotel (tarjeta de estancia)</option>
              </select>
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <Label>Color de la tarjeta</Label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-10 w-16 rounded border"
              />
              <span className="text-sm text-muted-foreground">{color}</span>
            </div>
          </div>

          {esHotel ? (
            <p className="text-sm text-muted-foreground">
              Al crear el hotel, el panel de reservas, los ajustes y la ubicación se configuran
              desde su panel. Sus credenciales de recepción se crean con el icono de llave.
            </p>
          ) : (
            <>
              <div className="grid gap-1.5">
                <Label>Nombre del programa</Label>
                <Input value={programName} onChange={(e) => setProgramName(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-1.5">
                  <Label>Sellos para el premio</Label>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={required}
                    onChange={(e) => setRequired(Number(e.target.value))}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label>Premio</Label>
                  <Input value={reward} onChange={(e) => setReward(e.target.value)} />
                </div>
              </div>

              <div className="mt-2 flex justify-center">
                <LoyaltyCard
                  businessName={name || "Tu negocio"}
                  programName={programName || "Tarjeta de sellos"}
                  rewardDescription={reward || "Un producto gratis"}
                  stamps={3}
                  stampsRequired={required || 10}
                  brandColor={color}
                />
              </div>
            </>
          )}

          <Button type="submit" size="lg" disabled={saving}>
            {saving ? "Creando…" : "Crear negocio"}
          </Button>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard: gestión diaria
// ---------------------------------------------------------------------------
export function Dashboard({
  business,
  programs,
  selectedProgramId,
  onSelectProgram,
  members,
  email,
  reload,
  onBack,
  switchable = [],
  onSwitchBusiness,
  canManagePrograms = true,
  planUsage = null,
}: {
  business: Business;
  programs: Program[];
  selectedProgramId: string | null;
  onSelectProgram: (programId: string) => void;
  members: Member[];
  email: string;
  reload: () => void;
  onBack?: () => void;
  /** Negocios entre los que puede cambiar esta sesión. Vacío = sin selector. */
  switchable?: SwitchableBusiness[];
  onSwitchBusiness?: (businessId: string) => void;
  /**
   * false para el comercio que entra por /p/{slug}: oculta lo que define el
   * trato comercial (editar el programa, crear otro, credenciales).
   *
   * Es solo presentación — el servidor ya rechaza esas acciones con
   * requireProgramOwner y requireAdmin. Aquí se ocultan para que el cliente no
   * vea botones que le van a dar error.
   */
  canManagePrograms?: boolean;
  /** Plan contratado y consumo. null si el negocio no tiene suscripción. */
  planUsage?: PlanUsage | null;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msgMember, setMsgMember] = useState<Member | null>(null);
  const [editMember, setEditMember] = useState<Member | null>(null);
  const [delMember, setDelMember] = useState<Member | null>(null);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [programEditOpen, setProgramEditOpen] = useState(false);
  const [credentialsOpen, setCredentialsOpen] = useState(false);
  // El QR de inscripción va plegado en móvil (ver el bloque donde se usa).
  const [qrAbierto, setQrAbierto] = useState(false);
  // Historial de sellos: se pide al desplegar una fila, de uno en uno.
  const [historialDe, setHistorialDe] = useState<string | null>(null);
  const [newProgramOpen, setNewProgramOpen] = useState(false);
  const [inactiveDays, setInactiveDays] = useState(30);
  const [memberFilter, setMemberFilter] = useState<"all" | "new" | "inactive">("all");
  const [birthdayMonth, setBirthdayMonth] = useState<number | null>(null);
  const [search, setSearch] = useState("");

  const selectedProgram = programs.find((p) => p.id === selectedProgramId) ?? programs[0] ?? null;
  const required = selectedProgram?.stamps_required ?? 1;

  const programMembers = selectedProgram
    ? members.filter((m) => m.program_id === selectedProgram.id)
    : [];
  const metrics = computeMetrics(programMembers, () => required, { inactiveDays });

  const q = search.trim().toLowerCase();
  const shownMembers = programMembers.filter((m) => {
    if (memberFilter === "new" && !isNewMember(m)) return false;
    if (memberFilter === "inactive" && !isInactiveMember(m, inactiveDays)) return false;
    if (birthdayMonth !== null && m.birth_month !== birthdayMonth) return false;
    if (q && !`${m.full_name} ${m.phone ?? ""} ${m.email ?? ""}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const enrollUrl =
    typeof window !== "undefined" && selectedProgram
      ? `${window.location.origin}/unirse/${business.slug}?program=${selectedProgram.id}`
      : "";

  /** Quita un sello dado por error. No pide confirmación: se deshace dando el
   *  sello otra vez, y un diálogo de más estorba en el mostrador. */
  async function quitarSello(m: Member) {
    setBusy(m.id);
    try {
      const token = await getAccessToken();
      await removeStampFn({ data: { token, memberId: m.id } });
      toast.success("Sello quitado", {
        description: "La tarjeta del cliente se actualizó, sin avisarle.",
      });
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function stamp(m: Member) {
    if (!selectedProgram) return;
    setBusy(m.id);
    try {
      const token = await getAccessToken();
      const res = await addStampFn({ data: { token, memberId: m.id } });
      // El mensaje dice lo que ocurrió de verdad. Antes afirmaba siempre
      // "Notificación enviada", incluso cuando Google no la iba a entregar por
      // haber pasado el límite diario — y entonces el comercio vuelve a sellar
      // pensando que falló, que es justo lo que agrava el problema.
      const detalle = res.push.mock
        ? "Push simulado (configura Google y Apple Wallet para el real)"
        : res.notificado
          ? "Notificación enviada al celular"
          : "Sin notificación: este cliente ya recibió 3 hoy (límite de Google). El sello sí se registró.";
      toast.success(res.completed ? "¡Tarjeta completa! 🎉" : "Sello agregado", {
        description: detalle,
      });
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  // Escanear el QR de un cliente para darle un sello (devuelve mensaje de estado).
  async function handleScan(memberId: string): Promise<{ ok: boolean; msg: string }> {
    try {
      const token = await getAccessToken();
      const res = await addStampFn({ data: { token, memberId } });
      reload();
      const msg = res.completed ? "¡Tarjeta completa! 🎉" : "Sello agregado ✅";
      toast.success(msg);
      return { ok: true, msg };
    } catch (err) {
      const m = err instanceof Error ? err.message : "Error";
      const friendly = /no eres due|No autorizado/i.test(m)
        ? "Esa tarjeta no es de tu negocio."
        : m;
      toast.error(friendly);
      return { ok: false, msg: friendly };
    }
  }

  async function redeem(m: Member) {
    setBusy(m.id);
    try {
      const token = await getAccessToken();
      await redeemRewardFn({ data: { token, memberId: m.id } });
      toast.success("Premio canjeado ✅");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function handleSendBirthdayGreeting() {
    if (!selectedProgram || shownMembers.length === 0) return;
    setBusy("birthday");
    try {
      const token = await getAccessToken();
      const title = `🎉 ¡Feliz cumpleaños!`;
      const body = `Hoy es tu día especial. Que disfrutes al máximo. 🎂`;

      await Promise.all(
        shownMembers.map((m) =>
          sendMemberMessageFn({
            data: { token, memberId: m.id, title, body },
          }),
        ),
      );

      toast.success(
        `Felicitaciones enviadas a ${shownMembers.length} cliente${shownMembers.length !== 1 ? "s" : ""}`,
      );
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al enviar felicitaciones");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-h-screen bg-background px-6 py-8">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="grid h-10 w-10 place-items-center rounded-full text-lg font-bold text-white"
              style={{ backgroundColor: business.brand_color }}
            >
              {business.name.charAt(0)}
            </div>
            <div>
              <h1 className="text-xl font-bold">{business.name}</h1>
              {programs.length > 1 ? (
                <div className="mt-2 flex gap-2">
                  {programs.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => onSelectProgram(p.id)}
                      className={`px-3 py-1 text-xs rounded-full font-medium transition ${
                        selectedProgramId === p.id
                          ? "bg-primary text-white"
                          : "bg-muted text-muted-foreground hover:bg-muted/80"
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground mt-1">
                {selectedProgram
                  ? `${selectedProgram.name} · ${selectedProgram.stamps_required} sellos = ${selectedProgram.reward_description}`
                  : "Sin programa"}
              </p>
              {selectedProgram && canManagePrograms ? (
                <div className="mt-2 flex gap-2">
                  {selectedProgram ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setProgramEditOpen(true)}
                        className="inline-flex items-center gap-1 rounded-md bg-muted px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted/80 transition"
                      >
                        <Pencil className="h-4 w-4" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setCredentialsOpen(true)}
                        className="inline-flex items-center gap-1 rounded-md bg-muted px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted/80 transition"
                      >
                        <Settings className="h-4 w-4" />
                        Credenciales
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setNewProgramOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition"
                  >
                    <Plus className="h-4 w-4" />
                    Nuevo programa
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Selector de negocio. Solo aparece si hay más de uno entre los que
                elegir: con un único comercio sería ruido, y el cliente que entra
                por /p/{slug} recibe la lista vacía a propósito. */}
            {!onBack && switchable.length > 1 && onSwitchBusiness ? (
              <select
                value={business.id}
                onChange={(e) => onSwitchBusiness(e.target.value)}
                aria-label="Cambiar de negocio"
                className="h-8 max-w-[10rem] rounded-md border border-input bg-transparent px-2 text-sm sm:max-w-none"
              >
                {switchable.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : null}
            {onBack ? (
              <Button variant="outline" size="sm" onClick={onBack} className="gap-1">
                <ArrowLeft className="h-4 w-4" /> Volver al admin
              </Button>
            ) : (
              <>
                <span className="hidden text-xs text-muted-foreground sm:inline">{email}</span>
                <Button variant="outline" size="sm" onClick={() => signOut()} className="gap-2">
                  <LogOut className="h-4 w-4" /> Salir
                </Button>
              </>
            )}
          </div>
        </div>

        {business.status === "paused" ? (
          <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
            ⚠️ <strong>Servicio pausado.</strong> No puedes inscribir clientes ni dar sellos.
            Contacta al administrador para reactivarlo.
          </div>
        ) : null}

        {/* Métricas */}
        {/* 3 columnas en móvil: con 5 métricas y 2 columnas salían 3 filas, y
            empujaban el buscador de clientes media pantalla hacia abajo. Dar un
            sello es lo que más se hace desde el celular, así que lo primero es
            llegar antes a la lista. */}
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          <MetricCard label="Clientes" value={metrics.total} />
          <MetricCard label="Nuevos (30d)" value={metrics.nuevos} />
          <MetricCard label="Sellos dados" value={metrics.sellosDados} />
          <MetricCard label="Premios" value={metrics.premios} />
          <MetricCard label="Inactivos" value={metrics.inactivos} warn={metrics.inactivos > 0} />
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_320px]">
          {/* QR de inscripción.
              Va PRIMERO en el DOM a propósito: en móvil el grid se apila, y
              antes este bloque quedaba detrás de toda la lista de clientes —
              a 1.156 px con solo cinco. Con cincuenta habría quedado enterrado,
              y es la segunda acción más usada del negocio después de dar sellos.
              En escritorio se recoloca arriba a la derecha con col/row-start,
              así que el diseño de dos columnas no cambia. */}
          <div className="md:col-start-2 md:row-start-1">
            <div className="rounded-xl border bg-card p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Stamp className="h-4 w-4 text-primary" /> Inscribe clientes
              </h3>

              {/* En móvil el QR va plegado: desplegado ocupa casi 400 px y
                  empujaba la lista de clientes —dar un sello es lo que más se
                  hace— fuera de la primera pantalla. Plegado ocupa una línea y
                  queda a un toque, siempre en el mismo sitio por larga que sea
                  la lista. En escritorio se muestra siempre. */}
              <Button
                variant="outline"
                className="mt-3 h-11 w-full md:hidden"
                aria-expanded={qrAbierto}
                onClick={() => setQrAbierto((v) => !v)}
              >
                {qrAbierto ? "Ocultar QR" : "Mostrar QR de inscripción"}
              </Button>

              <div className={qrAbierto ? "block" : "hidden md:block"}>
                <p className="mt-1 text-xs text-muted-foreground">
                  Que escaneen este QR o abran el enlace para agregar la tarjeta a Google Wallet o
                  Apple Wallet.
                </p>
                {enrollUrl ? (
                  <div className="mt-3 grid place-items-center rounded-lg bg-white p-3">
                    {/* Con logo se sube la corrección de errores a "H" (recupera
                      hasta un 30% del código). El logo tapa módulos: sin ese
                      margen el QR dejaría de leerse, y un QR bonito que no
                      escanea es peor que uno feo que sí.
                      32 de 160 px = 20% del ancho, dentro de lo que "H" tolera. */}
                    <QRCodeSVG
                      value={enrollUrl}
                      size={160}
                      level={business.logo_url ? "H" : "M"}
                      imageSettings={
                        business.logo_url
                          ? { src: business.logo_url, height: 32, width: 32, excavate: true }
                          : undefined
                      }
                    />
                  </div>
                ) : null}
                <div className="mt-3 flex gap-2">
                  <Input readOnly value={enrollUrl} className="text-xs" />
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Copiar enlace de inscripción"
                    title="Copiar enlace"
                    className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
                    onClick={() => {
                      navigator.clipboard.writeText(enrollUrl);
                      toast.success("Enlace copiado");
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <Link to="/unirse/$slug" params={{ slug: business.slug }} target="_blank">
                  <Button variant="link" size="sm" className="mt-1 px-0">
                    Abrir página de inscripción →
                  </Button>
                </Link>
              </div>
            </div>
          </div>

          {/* Miembros */}
          <div className="md:col-start-1 md:row-start-1 md:row-span-2">
            {/* En móvil el título va arriba y los botones debajo a lo ancho.
                Antes compartían línea y, para que cupieran, sus etiquetas se
                ocultaban: quedaban dos iconos sin ningún nombre accesible, así
                que no había forma de saber qué hacían ni leyéndolos con un
                lector de pantalla. */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-semibold">Clientes ({members.length})</h2>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="h-11 flex-1 gap-1 sm:h-9 sm:flex-none"
                  disabled={!selectedProgram}
                  onClick={() => setScanOpen(true)}
                >
                  <ScanLine className="h-4 w-4" />
                  Escanear QR
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-11 flex-1 gap-1 sm:h-9 sm:flex-none"
                  disabled={!selectedProgram || programMembers.length === 0}
                  onClick={() => setBroadcastOpen(true)}
                >
                  <Megaphone className="h-4 w-4" />
                  Aviso a todos
                </Button>
                {birthdayMonth !== null && shownMembers.length > 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() => handleSendBirthdayGreeting()}
                    disabled={busy !== null}
                  >
                    <Gift className="h-4 w-4" />
                    <span className="hidden sm:inline">Felicitar ({shownMembers.length})</span>
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Buscador + filtros */}
            {members.length > 0 ? (
              <div className="mt-3 space-y-2">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nombre, teléfono o email…"
                  className="h-8 text-sm"
                />
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { k: "all", label: `Todos (${metrics.total})` },
                      { k: "new", label: `Nuevos (${metrics.nuevos})` },
                      { k: "inactive", label: `Inactivos (${metrics.inactivos})` },
                    ] as const
                  ).map((f) => (
                    <Button
                      key={f.k}
                      size="sm"
                      variant={memberFilter === f.k ? "default" : "outline"}
                      className="h-7"
                      onClick={() => setMemberFilter(f.k)}
                    >
                      {f.label}
                    </Button>
                  ))}
                  {memberFilter === "inactive" ? (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      sin volver en
                      <select
                        value={inactiveDays}
                        onChange={(e) => setInactiveDays(Number(e.target.value))}
                        className="h-7 rounded-md border border-input bg-transparent px-2"
                      >
                        <option value={15}>15 días</option>
                        <option value={30}>30 días</option>
                        <option value={60}>60 días</option>
                        <option value={90}>90 días</option>
                      </select>
                    </span>
                  ) : null}
                  <select
                    value={birthdayMonth ?? ""}
                    onChange={(e) =>
                      setBirthdayMonth(e.target.value ? Number(e.target.value) : null)
                    }
                    className="h-7 rounded-md border border-input bg-background px-2 text-sm"
                  >
                    <option value="">Todos los meses</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                      <option key={month} value={month}>
                        {new Date(2000, month - 1).toLocaleDateString("es-ES", { month: "long" })}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            {members.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                Aún no hay clientes. Comparte el QR de inscripción para que se registren.
              </div>
            ) : shownMembers.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                {memberFilter === "inactive"
                  ? "No hay clientes inactivos en esta ventana. 🎉"
                  : "Ningún cliente coincide con el filtro/búsqueda."}
              </div>
            ) : (
              <ul className="mt-3 divide-y rounded-xl border">
                {shownMembers.map((m) => {
                  const done = selectedProgram
                    ? m.stamps >= selectedProgram.stamps_required
                    : false;
                  const inactive = isInactiveMember(m, inactiveDays);
                  const nuevo = isNewMember(m);
                  return (
                    <li key={m.id} className="p-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          {/* flex-wrap en vez de truncate: con el nombre, las
                            insignias y ahora el WhatsApp, en un celular no cabe
                            todo en una línea y truncate cortaba justo el dato
                            nuevo. Prefiere envolver antes que ocultar. */}
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                            {m.full_name}
                            {nuevo ? (
                              <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] font-medium text-green-600 dark:text-green-400">
                                Nuevo
                              </span>
                            ) : null}
                            {inactive ? (
                              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                Inactivo
                              </span>
                            ) : null}
                            {m.wallet_object_id ? (
                              <span
                                className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400"
                                title="Google Wallet"
                              >
                                Google ✓
                              </span>
                            ) : null}
                            {m.apple_pass_serial_number ? (
                              <span
                                className="rounded-full bg-gray-500/15 px-2 py-0.5 text-[10px] font-medium text-gray-600 dark:text-gray-400"
                                title="Apple Wallet"
                              >
                                Apple ✓
                              </span>
                            ) : null}
                            {/* WhatsApp al final del renglón del nombre. Es
                              opcional al inscribirse, así que muchos clientes no
                              lo tienen y entonces no se pinta nada: un hueco
                              vacío ensuciaría la fila sin aportar. */}
                            {m.phone
                              ? (() => {
                                  const wa = enlaceWhatsApp(m.phone);
                                  const contenido = (
                                    <>
                                      <MessageCircle className="h-3 w-3 shrink-0" />
                                      {m.phone}
                                    </>
                                  );
                                  // Si el número no da un enlace válido se muestra
                                  // igual, pero como texto: mejor eso que un enlace
                                  // que abre WhatsApp en una conversación vacía.
                                  return wa ? (
                                    <a
                                      href={wa}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title={`Escribir a ${m.full_name} por WhatsApp`}
                                      className="flex items-center gap-1 text-xs font-normal text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-green-600"
                                    >
                                      {contenido}
                                    </a>
                                  ) : (
                                    <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                                      {contenido}
                                    </span>
                                  );
                                })()
                              : null}
                          </p>
                          {/* La línea de sellos despliega el historial. Se usa un
                            botón y no un div con onClick para que funcione con
                            teclado y lo anuncie un lector de pantalla. */}
                          <button
                            type="button"
                            onClick={() => setHistorialDe((v) => (v === m.id ? null : m.id))}
                            aria-expanded={historialDe === m.id}
                            className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                          >
                            {m.stamps}/{selectedProgram?.stamps_required ?? "?"} sellos ·{" "}
                            {m.rewards_redeemed} premios
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${historialDe === m.id ? "rotate-180" : ""}`}
                            />
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Enviar mensaje"
                            onClick={() => setMsgMember(m)}
                            className="gap-1"
                          >
                            <Send className="h-4 w-4" />
                            <span className="hidden sm:inline">Mensaje</span>
                          </Button>
                          {done ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy === m.id}
                              onClick={() => redeem(m)}
                              className="gap-1"
                            >
                              <Gift className="h-4 w-4" /> Canjear
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              disabled={busy === m.id}
                              onClick={() => stamp(m)}
                              className="gap-1"
                            >
                              <Plus className="h-4 w-4" /> Sello
                            </Button>
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                title="Más opciones"
                                aria-label="Más opciones"
                                className="h-11 w-11 sm:h-9 sm:w-9"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                disabled={m.stamps <= 0 || busy === m.id}
                                onClick={() => quitarSello(m)}
                              >
                                <Minus className="mr-2 h-4 w-4" /> Quitar un sello
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setEditMember(m)}>
                                <Pencil className="mr-2 h-4 w-4" /> Editar cliente
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => setDelMember(m)}
                                className="text-red-600 focus:text-red-700"
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Eliminar tarjeta
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      {historialDe === m.id ? <MemberHistory memberId={m.id} /> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Ajustes y configuración: debajo de todo también en móvil. */}
          <aside className="space-y-4 md:col-start-2 md:row-start-2">
            {planUsage ? <PlanCard usage={planUsage} /> : null}

            <LogoEditor business={business} reload={reload} />

            <LocationEditor business={business} reload={reload} />

            {selectedProgram ? (
              <WelcomeMessageEditor program={selectedProgram} reload={reload} />
            ) : null}

            {selectedProgram ? (
              <StampMessageEditor program={selectedProgram} reload={reload} />
            ) : null}
          </aside>
        </div>
      </div>

      <MemberMessageDialog
        member={msgMember}
        businessName={business.name}
        onClose={() => setMsgMember(null)}
      />
      {selectedProgram ? (
        <BroadcastDialog
          program={selectedProgram}
          memberCount={programMembers.length}
          open={broadcastOpen}
          onClose={() => setBroadcastOpen(false)}
        />
      ) : null}
      <ScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onDetect={handleScan} />
      <MemberEditDialog member={editMember} onClose={() => setEditMember(null)} reload={reload} />
      <MemberDeleteDialog member={delMember} onClose={() => setDelMember(null)} reload={reload} />
      {selectedProgram ? (
        <ProgramEditDialog
          program={selectedProgram}
          open={programEditOpen}
          onClose={() => setProgramEditOpen(false)}
          reload={reload}
        />
      ) : null}
      <BusinessCredentialsDialog
        business={business!}
        open={credentialsOpen}
        onClose={() => setCredentialsOpen(false)}
        reload={reload}
      />
      <NewProgramDialog
        open={newProgramOpen}
        onClose={() => setNewProgramOpen(false)}
        reload={reload}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editar el programa de sellos (nombre, sellos requeridos, premio)
// ---------------------------------------------------------------------------
function ProgramEditDialog({
  program,
  open,
  onClose,
  reload,
}: {
  program: Program;
  open: boolean;
  onClose: () => void;
  reload: () => void;
}) {
  const [name, setName] = useState(program.name);
  const [required, setRequired] = useState(program.stamps_required);
  const [reward, setReward] = useState(program.reward_description);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(program.name);
      setRequired(program.stamps_required);
      setReward(program.reward_description);
    }
  }, [open, program]);

  async function save() {
    if (name.trim().length < 1 || reward.trim().length < 1) {
      return toast.error("Completa el nombre y el premio.");
    }
    setSaving(true);
    try {
      const token = await getAccessToken();
      await updateProgramFn({
        data: {
          token,
          programId: program.id,
          name: name.trim(),
          stamps_required: required,
          reward_description: reward.trim(),
        },
      });
      toast.success("Programa actualizado");
      onClose();
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar programa de sellos</DialogTitle>
          <DialogDescription>
            Cambia el nombre, cuántos sellos se necesitan y el premio. Se refleja en las tarjetas.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Nombre del programa</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Sellos para el premio</Label>
              <Input
                type="number"
                min={1}
                max={30}
                value={required}
                onChange={(e) => setRequired(Number(e.target.value))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Premio</Label>
              <Input value={reward} onChange={(e) => setReward(e.target.value)} maxLength={120} />
            </div>
          </div>
          <p className="rounded-lg bg-muted/50 p-2 text-[11px] text-muted-foreground">
            Nota: si cambias los sellos requeridos, el contador de cada cliente se ajusta en su
            próximo sello. Los clientes con sellos suficientes podrán canjear.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Guardando…" : "Guardar cambios"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Crear nuevo programa
// ---------------------------------------------------------------------------
function NewProgramDialog({
  open,
  onClose,
  reload,
}: {
  open: boolean;
  onClose: () => void;
  reload: () => void;
}) {
  const [name, setName] = useState("");
  const [required, setRequired] = useState(10);
  const [reward, setReward] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setRequired(10);
      setReward("");
    }
  }, [open]);

  async function save() {
    if (name.trim().length < 2) return toast.error("Escribe el nombre del programa");
    if (reward.trim().length < 2) return toast.error("Escribe la descripción del premio");
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await createProgramFn({
        data: {
          token,
          name: name.trim(),
          stamps_required: required,
          reward_description: reward.trim(),
        },
      });
      toast.success("¡Programa creado!");
      onClose();
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo programa de lealtad</DialogTitle>
          <DialogDescription>Crea un nuevo programa para tus clientes.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Nombre del programa</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Tarjeta Compras"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Sellos para el premio</Label>
              <Input
                type="number"
                min={1}
                max={30}
                value={required}
                onChange={(e) => setRequired(Number(e.target.value))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Premio</Label>
              <Input
                value={reward}
                onChange={(e) => setReward(e.target.value)}
                placeholder="Ej: Descuento 20%"
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Creando…" : "Crear programa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Escanear el QR de la tarjeta del cliente (cámara) para dar un sello
// ---------------------------------------------------------------------------
function ScanDialog({
  open,
  onClose,
  onDetect,
}: {
  open: boolean;
  onClose: () => void;
  onDetect: (memberId: string) => Promise<{ ok: boolean; msg: string }>;
}) {
  const [status, setStatus] = useState("Iniciando cámara…");
  const detectRef = useRef(onDetect);
  detectRef.current = onDetect;
  const busyRef = useRef(false);
  const lastRef = useRef<{ id: string; t: number }>({ id: "", t: 0 });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let scanner: any = null;
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    async function onScan(text: string) {
      const now = Date.now();
      if (!UUID.test(text.trim())) {
        setStatus("Ese QR no es una tarjeta válida.");
        return;
      }
      const id = text.trim();
      if (busyRef.current) return;
      if (lastRef.current.id === id && now - lastRef.current.t < 4000) return;
      lastRef.current = { id, t: now };
      busyRef.current = true;
      setStatus("Procesando…");
      const res = await detectRef.current(id);
      setStatus(res.msg + " — puedes escanear el siguiente.");
      setTimeout(() => {
        busyRef.current = false;
      }, 1500);
    }

    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        scanner = new Html5Qrcode("qr-reader-region", { verbose: false } as never);
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: 240 },
          onScan,
          () => {},
        );
        if (!cancelled) setStatus("Apunta al QR de la tarjeta del cliente.");
      } catch {
        setStatus("No se pudo abrir la cámara. Revisa los permisos del navegador.");
      }
    })();

    return () => {
      cancelled = true;
      if (scanner) {
        scanner
          .stop()
          .then(() => scanner.clear())
          .catch(() => {});
      }
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-5 w-5 text-primary" /> Escanear QR del cliente
          </DialogTitle>
          <DialogDescription>
            Suma un sello escaneando el código QR de la tarjeta de Google o Apple Wallet del
            cliente.
          </DialogDescription>
        </DialogHeader>
        <div
          id="qr-reader-region"
          className="mx-auto w-full max-w-xs overflow-hidden rounded-lg border"
        />
        <p className="text-center text-sm text-muted-foreground">{status}</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Enviar un aviso a TODOS los clientes (promoción / aviso importante)
// ---------------------------------------------------------------------------
function BroadcastDialog({
  program,
  memberCount,
  open,
  onClose,
}: {
  program: Program;
  memberCount: number;
  open: boolean;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setBody("");
    }
  }, [open]);

  async function send() {
    if (title.trim().length < 1 || body.trim().length < 1) {
      return toast.error("Escribe un título y un mensaje.");
    }
    setSending(true);
    try {
      const token = await getAccessToken();
      const res = await broadcastFn({
        data: { token, programId: program.id, title: title.trim(), body: body.trim() },
      });
      toast.success("Aviso enviado", {
        description: res.mock
          ? "Push simulado (configura Google y Apple Wallet para el real)"
          : `Enviado a ${res.sent} de ${res.total} clientes${res.failed ? ` (${res.failed} fallaron)` : ""}`,
      });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" /> Aviso a todos los clientes
          </DialogTitle>
          <DialogDescription>
            Se enviará a los <strong>{memberCount}</strong> clientes con la tarjeta, con
            notificación. Puedes usar <span className="font-mono">{"{negocio}"}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
          ⚠️ Google permite <strong>máximo 3 avisos con notificación cada 24 h</strong> por tarjeta.
          Úsalo solo para promos o avisos importantes.
        </div>

        <div className="grid gap-1.5">
          <Label>Título</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="¡Promo de fin de semana! 🎉"
            maxLength={60}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Mensaje</Label>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder="2x1 en todos los productos este sábado en {negocio}. ¡Te esperamos!"
            maxLength={300}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={sending}>
            Cancelar
          </Button>
          <Button onClick={send} disabled={sending} className="gap-1">
            <Megaphone className="h-4 w-4" /> {sending ? "Enviando…" : `Enviar a ${memberCount}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Enviar un mensaje personalizado a un cliente (cumpleaños, promo…)
// ---------------------------------------------------------------------------
const MESSAGE_PRESETS: { label: string; title: string; body: string }[] = [
  {
    label: "🎂 Cumpleaños",
    title: "¡Feliz cumpleaños, {nombre}! 🎂",
    body: "En {negocio} queremos celebrarte. Pásate y reclama una sorpresa especial. 🎁",
  },
  {
    label: "💜 Te extrañamos",
    title: "¡Te extrañamos, {nombre}!",
    body: "Hace rato no te vemos por {negocio}. Vuelve pronto y sigue sumando sellos.",
  },
  {
    label: "🎉 Promo",
    title: "Promo especial para ti 🎉",
    body: "{nombre}, hoy tenemos algo especial en {negocio}. ¡Te esperamos!",
  },
];

function MemberMessageDialog({
  member,
  businessName,
  onClose,
}: {
  member: Member | null;
  businessName: string;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  function openWhatsApp() {
    if (!member) return;
    const phone = (member.phone || "").replace(/\D/g, "");
    if (!phone) {
      toast.error("Este cliente no dejó número de WhatsApp.");
      return;
    }
    const fill = (s: string) =>
      s.replace(/\{nombre\}/g, member.full_name).replace(/\{negocio\}/g, businessName);
    const t = fill(title.trim());
    const b = fill(body.trim());
    const text = [t, b].filter(Boolean).join("\n\n") || fill(`¡Hola {nombre}!`);
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank");
  }

  // Reinicia los campos cada vez que se abre para un cliente distinto.
  useEffect(() => {
    if (member) {
      setTitle("");
      setBody("");
    }
  }, [member]);

  async function send() {
    if (!member) return;
    if (title.trim().length < 1 || body.trim().length < 1) {
      return toast.error("Escribe un título y un mensaje.");
    }
    setSending(true);
    try {
      const token = await getAccessToken();
      const res = await sendMemberMessageFn({
        data: { token, memberId: member.id, title: title.trim(), body: body.trim() },
      });
      toast.success("Mensaje enviado", {
        description: res.push.mock
          ? "Push simulado (configura Google y Apple Wallet para el real)"
          : "Le llegó a la tarjeta del cliente",
      });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar mensaje a {member?.full_name}</DialogTitle>
          <DialogDescription>
            Envíalo a su tarjeta de Google o Apple Wallet (notificación) o por WhatsApp. Puedes usar{" "}
            <span className="font-mono">{"{nombre}"}</span> y{" "}
            <span className="font-mono">{"{negocio}"}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-1">
          {MESSAGE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setTitle(p.title);
                setBody(p.body);
              }}
              className="rounded-full border px-2.5 py-1 text-xs hover:bg-accent"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid gap-1.5">
          <Label>Título</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="¡Feliz cumpleaños! 🎂"
            maxLength={60}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Mensaje</Label>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder="Escribe tu mensaje…"
            maxLength={300}
          />
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            onClick={openWhatsApp}
            disabled={sending}
            className="gap-1 text-green-600 hover:text-green-700"
            title={
              member?.phone ? "Abrir WhatsApp con el mensaje" : "Este cliente no dejó WhatsApp"
            }
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </Button>
          <div className="flex gap-2 sm:ml-auto">
            <Button variant="outline" onClick={onClose} disabled={sending}>
              Cancelar
            </Button>
            <Button onClick={send} disabled={sending} className="gap-1">
              <Send className="h-4 w-4" /> {sending ? "Enviando…" : "Enviar a Wallet"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Editar la información de un cliente
// ---------------------------------------------------------------------------
function MemberEditDialog({
  member,
  onClose,
  reload,
}: {
  member: Member | null;
  onClose: () => void;
  reload: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [birthMonth, setBirthMonth] = useState<number | null>(null);
  const [birthDay, setBirthDay] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (member) {
      setName(member.full_name);
      setPhone(member.phone ?? "");
      setBirthMonth(member.birth_month ?? null);
      setBirthDay(member.birth_day ?? null);
    }
  }, [member]);

  if (!member) return null;

  async function save() {
    if (!member) return;
    if (name.trim().length < 2) return toast.error("Escribe el nombre del cliente.");
    setSaving(true);
    try {
      const token = await getAccessToken();
      await updateMemberFn({
        data: {
          token,
          memberId: member.id,
          full_name: name.trim(),
          phone: phone.trim() || null,
          email: null,
          birth_month: birthMonth,
          birth_day: birthDay,
        },
      });
      toast.success("Cliente actualizado");
      onClose();
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar cliente</DialogTitle>
          <DialogDescription>Actualiza los datos de {member.full_name}.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Nombre</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>
          <div className="grid gap-1.5">
            <Label>WhatsApp</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+57…" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Mes de nacimiento</Label>
              <select
                value={birthMonth ?? ""}
                onChange={(e) => setBirthMonth(e.target.value ? Number(e.target.value) : null)}
                className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Sin mes</option>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                  <option key={month} value={month}>
                    {new Date(2000, month - 1).toLocaleDateString("es-ES", { month: "long" })}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label>Día de nacimiento</Label>
              <select
                value={birthDay ?? ""}
                onChange={(e) => setBirthDay(e.target.value ? Number(e.target.value) : null)}
                className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Sin día</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Eliminar la tarjeta de un cliente
// ---------------------------------------------------------------------------
function MemberDeleteDialog({
  member,
  onClose,
  reload,
}: {
  member: Member | null;
  onClose: () => void;
  reload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!member) return null;

  async function del() {
    if (!member) return;
    setBusy(true);
    try {
      const token = await getAccessToken();
      await deleteMemberFn({ data: { token, memberId: member.id } });
      toast.success("Tarjeta eliminada");
      onClose();
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Eliminar tarjeta</DialogTitle>
          <DialogDescription>
            Se eliminará a <strong>{member.full_name}</strong> y su historial de sellos. Su pase se
            marcará como expirado en Google y Apple Wallet. No se puede deshacer.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button className="bg-red-600 text-white hover:bg-red-700" onClick={del} disabled={busy}>
            {busy ? "Eliminando…" : "Sí, eliminar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Subir/cambiar el logo del negocio
// ---------------------------------------------------------------------------
/**
 * Plan contratado y consumo.
 *
 * El comercio no tenía forma de saber en qué plan está: había que mirar la base
 * de datos. Con el alta self-service eso deja de valer — alguien elige
 * Empresarial, paga, y quiere verlo escrito.
 *
 * La barra de consumo además le avisa de que se está quedando corto, que es
 * justo el momento de subir de plan.
 */
/**
 * Historial de sellos y canjes de un cliente, desplegado bajo su fila.
 *
 * Carga al montarse, que es cuando el comercio despliega la fila. Así no se
 * traen los historiales de todos los clientes en cada carga del panel para
 * mostrar casi ninguno.
 */
/**
 * Convierte el teléfono guardado en un enlace de WhatsApp.
 *
 * wa.me exige el número con código de país y solo dígitos: un 3184735227 tal
 * cual no abre nada. Los números se guardan a 10 dígitos sin prefijo, así que
 * se antepone el 57 de COLOMBIA.
 *
 * ⚠️ Si algún día hay comercios fuera de Colombia, esto hay que revisarlo: lo
 * correcto entonces sería guardar el teléfono ya con su prefijo al inscribir,
 * en vez de adivinarlo aquí.
 *
 * Devuelve null si no hay nada que enlazar, para no pintar un enlace roto.
 */
const PREFIJO_PAIS = "57";

function enlaceWhatsApp(telefono: string | null): string | null {
  if (!telefono) return null;
  const digitos = telefono.replace(/\D/g, "");
  if (digitos.length < 7) return null; // demasiado corto para ser un móvil
  const conPais = digitos.length === 10 ? `${PREFIJO_PAIS}${digitos}` : digitos;
  return `https://wa.me/${conPais}`;
}

function MemberHistory({ memberId }: { memberId: string }) {
  const [events, setEvents] = useState<StampEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const token = await getAccessToken();
        const res = await getMemberHistoryFn({ data: { token, memberId } });
        if (vivo) setEvents(res);
      } catch (err) {
        if (vivo) setError(err instanceof Error ? err.message : "No se pudo cargar el historial");
      }
    })();
    // Evita escribir en un componente ya desmontado si el comercio cierra la
    // fila antes de que llegue la respuesta.
    return () => {
      vivo = false;
    };
  }, [memberId]);

  if (error) {
    return <p className="mt-2 rounded-lg bg-muted/50 p-3 text-xs text-red-600">{error}</p>;
  }
  if (!events) {
    return (
      <p className="mt-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">Cargando…</p>
    );
  }
  if (events.length === 0) {
    return (
      <p className="mt-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
        Todavía no hay movimientos.
      </p>
    );
  }

  return (
    <ol className="mt-2 grid gap-1.5 rounded-lg bg-muted/50 p-3">
      {events.map((e) => {
        const fecha = new Date(e.created_at);
        const canje = e.kind === "redeem";
        return (
          <li key={e.id} className="flex items-baseline justify-between gap-3 text-xs">
            <span className="flex items-center gap-1.5">
              <span
                className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                  canje ? "bg-amber-500" : "bg-primary"
                }`}
              />
              <span className={canje ? "font-medium text-amber-700 dark:text-amber-400" : ""}>
                {canje
                  ? `Premio canjeado${e.note ? `: ${e.note}` : ""}`
                  : e.kind === "adjust"
                    ? `Ajuste (${e.delta > 0 ? "+" : ""}${e.delta})`
                    : e.delta === 1
                      ? "Sello"
                      : `${e.delta > 0 ? "+" : ""}${e.delta} sellos`}
              </span>
            </span>
            <span className="shrink-0 text-muted-foreground">
              {fecha.toLocaleDateString("es-CO", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
              {" · "}
              {fecha.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function PlanCard({ usage }: { usage: PlanUsage }) {
  // 999+ es el "ilimitado" de los planes grandes: ahí una barra de progreso no
  // dice nada, así que no se pinta.
  const ilimitado = usage.maxMembers >= 999999;
  const pct = ilimitado ? 0 : Math.min(100, Math.round((usage.members / usage.maxMembers) * 100));
  const apretado = !ilimitado && pct >= 80;

  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Gift className="h-4 w-4 text-primary" /> Tu plan
      </h3>

      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-lg font-bold">{usage.planName}</span>
        <span className="text-xs text-muted-foreground">
          ${usage.priceCop.toLocaleString("es-CO")} COP/mes
        </span>
      </div>

      <div className="mt-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Clientes</span>
          <span className={apretado ? "font-semibold text-amber-600" : "font-medium"}>
            {usage.members.toLocaleString("es-CO")}
            {ilimitado ? "" : ` de ${usage.maxMembers.toLocaleString("es-CO")}`}
          </span>
        </div>
        {ilimitado ? null : (
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${apretado ? "bg-amber-500" : "bg-primary"}`}
              style={{ width: `${Math.max(pct, 2)}%` }}
            />
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Programas</span>
        <span className="font-medium">
          {usage.programs}
          {usage.maxPrograms >= 999 ? "" : ` de ${usage.maxPrograms}`}
        </span>
      </div>

      {apretado ? (
        <p className="mt-3 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
          Te quedan pocos cupos de cliente. Habla con quien administra tu programa para ampliar el
          plan.
        </p>
      ) : null}
    </div>
  );
}

export function LogoEditor({ business, reload }: { business: Business; reload: () => void }) {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Usa una imagen PNG, JPG o WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La imagen supera 5MB.");
      return;
    }
    setUploading(true);
    try {
      // Se normaliza en el navegador: en Cloudflare no hay con qué decodificar
      // imágenes. Sale un PNG cuadrado y ligero, que es lo único que Apple
      // acepta dentro del pase.
      const { dataBase64, contentType } = await normalizarLogo(file);
      const token = await getAccessToken();
      await uploadLogoFn({
        data: { token, businessId: business.id, contentType, dataBase64 },
      });
      toast.success("Logo actualizado", { description: "Ya aparece en la tarjeta de Wallet." });
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ImagePlus className="h-4 w-4 text-primary" /> Logo del negocio
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Aparece en la tarjeta de Google y Apple Wallet. Cuadrado. Lo recortamos y optimizamos solos;
        máx. 5MB.
      </p>
      <div className="mt-3 flex items-center gap-3">
        {business.logo_url ? (
          <img
            src={business.logo_url}
            alt="Logo"
            className="h-14 w-14 rounded-lg border object-cover"
          />
        ) : (
          <div
            className="grid h-14 w-14 place-items-center rounded-lg border text-lg font-bold text-white"
            style={{ backgroundColor: business.brand_color }}
          >
            {business.name.charAt(0)}
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={onFile}
          className="hidden"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? "Subiendo…" : business.logo_url ? "Cambiar logo" : "Subir logo"}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Alertas de proximidad: ubicación del negocio
// ---------------------------------------------------------------------------
export function LocationEditor({ business, reload }: { business: Business; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const hasLoc = business.latitude != null && business.longitude != null;

  async function save(latitude: number | null, longitude: number | null, okMsg: string) {
    setBusy(true);
    try {
      const token = await getAccessToken();
      await setBusinessLocationFn({
        data: { token, businessId: business.id, latitude, longitude },
      });
      toast.success(okMsg);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  function useCurrent() {
    if (!navigator.geolocation) {
      toast.error("Tu navegador no soporta geolocalización.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => save(pos.coords.latitude, pos.coords.longitude, "Ubicación guardada"),
      () => {
        setBusy(false);
        toast.error("No se pudo obtener la ubicación. Acepta el permiso de ubicación.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <MapPin className="h-4 w-4 text-primary" /> Alertas de proximidad
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Cuando un cliente pase cerca de tu negocio, Google Wallet le mostrará su tarjeta. La
        distancia la decide Google (~150 m).
      </p>
      {hasLoc ? (
        <p className="mt-2 text-xs">
          📍 Ubicación configurada ({business.latitude!.toFixed(5)},{" "}
          {business.longitude!.toFixed(5)})
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Sin ubicación configurada.</p>
      )}
      <div className="mt-3 flex gap-2">
        <Button size="sm" className="gap-1" disabled={busy} onClick={useCurrent}>
          <MapPin className="h-4 w-4" />
          {busy ? "Obteniendo…" : hasLoc ? "Actualizar ubicación" : "Usar mi ubicación actual"}
        </Button>
        {hasLoc ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => save(null, null, "Ubicación eliminada")}
          >
            Quitar
          </Button>
        ) : null}
      </div>

      <p className="mt-2 text-[11px] text-muted-foreground">
        💡 Consejo: hazlo estando físicamente en el local para capturar la ubicación correcta.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor del mensaje de bienvenida (al inscribirse)
// ---------------------------------------------------------------------------
function MetricCard({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className={`rounded-xl border bg-card p-3 ${warn ? "border-amber-500/40" : ""}`}>
      <p
        className={`text-xl font-bold leading-none ${warn ? "text-amber-600 dark:text-amber-400" : ""}`}
      >
        {value}
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function WelcomeMessageEditor({ program, reload }: { program: Program; reload: () => void }) {
  const [text, setText] = useState(program.welcome_message ?? "");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const token = await getAccessToken();
      await updateWelcomeMessageFn({
        data: { token, programId: program.id, welcome_message: text.trim() || null },
      });
      toast.success("Mensaje de bienvenida guardado");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <BellRing className="h-4 w-4 text-primary" /> Mensaje de bienvenida
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Aparece en la tarjeta del cliente al inscribirse. Puedes usar{" "}
        <span className="font-mono">{"{nombre}"}</span> y{" "}
        <span className="font-mono">{"{negocio}"}</span>. Vacío = mensaje por defecto.
      </p>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        className="mt-2 text-sm"
        placeholder="Ej.: ¡Hola {nombre}! Gracias por unirte a {negocio}. 🎉"
      />
      <Button size="sm" onClick={save} disabled={saving} className="mt-2 w-full">
        {saving ? "Guardando…" : "Guardar bienvenida"}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor del mensaje push que recibe el cliente al recibir un sello
// ---------------------------------------------------------------------------
function StampMessageEditor({ program, reload }: { program: Program; reload: () => void }) {
  const [text, setText] = useState(program.stamp_message ?? "");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const token = await getAccessToken();
      await updateStampMessageFn({
        data: { token, programId: program.id, stamp_message: text.trim() || null },
      });
      toast.success("Mensaje guardado");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <BellRing className="h-4 w-4 text-primary" /> Mensaje al dar un sello
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Escribe la notificación push que recibirá tu cliente al darle un sello. Si lo dejas vacío,
        se usa un mensaje por defecto.
      </p>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        className="mt-2 text-sm"
        placeholder="Ej.: ¡Gracias por tu visita! Un sello más para tu premio 🎁"
      />
      <div className="mt-2 flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => setText("")}
          disabled={saving || text.length === 0}
        >
          Limpiar
        </Button>
        <Button size="sm" onClick={save} disabled={saving} className="flex-1">
          {saving ? "Guardando…" : "Guardar mensaje"}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Configurar credenciales de Google Wallet para el programa
// ---------------------------------------------------------------------------

// Configurar credenciales de acceso del negocio
// ---------------------------------------------------------------------------
function BusinessCredentialsDialog({
  business,
  open,
  onClose,
  reload,
}: {
  business: Business;
  open: boolean;
  onClose: () => void;
  reload: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (username.trim().length < 3) {
      toast.error("El usuario debe tener al menos 3 caracteres");
      return;
    }
    if (password.trim().length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres");
      return;
    }

    setSaving(true);
    try {
      const token = await getAccessToken();
      await updateBusinessCredentialsFn({
        data: {
          token,
          businessId: business.id,
          username: username.trim(),
          password: password.trim(),
        },
      });
      toast.success("Credenciales de acceso configuradas correctamente.");
      onClose();
      setUsername("");
      setPassword("");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-primary" /> Credenciales de acceso
          </DialogTitle>
          <DialogDescription>
            Usuario y contraseña para acceder al panel de {business.name}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg bg-green-500/10 p-3 text-xs text-green-700 dark:text-green-400">
          🔑 Estas credenciales se usan para acceder a través del link directo: /p/{business.slug}
        </div>

        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="biz-username">Nombre de usuario</Label>
            <Input
              id="biz-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ej: admin_uruguay"
              disabled={saving}
              maxLength={50}
            />
            <p className="text-xs text-muted-foreground">Mínimo 3 caracteres</p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="biz-password">Contraseña</Label>
            <PasswordInput
              id="biz-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={saving}
              maxLength={100}
            />
            <p className="text-xs text-muted-foreground">Mínimo 6 caracteres</p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={saving || !username || !password}>
            {saving ? "Guardando…" : "Guardar credenciales"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
