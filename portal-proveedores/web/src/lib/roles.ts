// Roles de back office por empresa (tabla usuarios_empresa). 'proveedor' es el rol de quien factura (usuarios_proveedor).
export const ROLES = ["direccion", "admin", "aprobador", "operador", "proveedor"] as const;
export type Rol = (typeof ROLES)[number];
export type Accion = "ver" | "operar" | "administrar";

export const ROLES_BACKOFFICE: Rol[] = ["direccion", "admin", "aprobador", "operador"];
const PERMISOS: Record<Accion, Rol[]> = {
  ver: ROLES_BACKOFFICE,                       // dirección solo mira
  operar: ["admin", "aprobador", "operador"],  // cargar/aprobar/exportar
  administrar: ["admin"],                      // empresas, usuarios, configuración
};

export const esRol = (x: unknown): x is Rol => typeof x === "string" && (ROLES as readonly string[]).includes(x);
export const puedeHacer = (rol: Rol | null | undefined, accion: Accion) => !!rol && PERMISOS[accion].includes(rol);
/** ¿Alguno de los roles permite la acción? */
export const algunoPuede = (roles: Rol[], accion: Accion) => roles.some((r) => puedeHacer(r, accion));
