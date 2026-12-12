/**
 * EstrategiaTrade D2 - P7. Motor puro de flujo de aprobacion (SIN escrituras).
 * IMPORTANTE: no constituye autorizacion de servidor ni habilita activacion.
 * Las decisiones de acceso y transacciones deben verificarse en backend/reglas.
 */
export const ESTADOS_D2 = Object.freeze({
  BORRADOR: 'borrador', REVISION: 'en_revision', APROBADA: 'aprobada',
  RECHAZADA: 'rechazada', ACTIVA: 'activa', FINALIZADA: 'finalizada',
});

const ACCIONES = Object.freeze({
  solicitar_revision: {desde: ['borrador', 'rechazada'], hacia: 'en_revision'},
  aprobar: {desde: ['en_revision'], hacia: 'aprobada'},
  rechazar: {desde: ['en_revision'], hacia: 'rechazada'},
  activar: {desde: ['aprobada'], hacia: 'activa'},
  finalizar: {desde: ['activa'], hacia: 'finalizada'},
});

const texto = v => String(v ?? '').trim();
const isoValida = v => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && /\d{4}-\d{2}-\d{2}T/.test(v);
const diaValido = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));
const limpio = x => JSON.parse(JSON.stringify(x));

export function resumenSnapshotD2(p = {}) {
  return {
    actividadId: texto(p.actividadId),
    actividadNombre: texto(p.actividadNombre),
    descripcion: texto(p.descripcion || p.objeto || p.entregable),
    inicio: texto(p.inicio), fin: texto(p.fin),
    frecuencia: texto(p.frecuencia),
    diasSemana: limpio(p.diasSemana || p.dias || []),
    fechas: limpio(p.fechas || []),
    horaCorte: texto(p.horaCorte),
    alcance: limpio(p.alcance || {}),
    asignaciones: limpio(p.asignaciones || []),
    puntos: Number(p.puntos ?? p.puntosPosibles ?? 0),
  };
}

/** Representacion estable para comparar versiones; NO es firma criptografica. */
export function serializarVersionD2(obj) {
  const ordenar = x => Array.isArray(x) ? x.map(ordenar) :
    x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ordenar(x[k])])) : x;
  return JSON.stringify(ordenar(obj));
}

/** Rechaza cambios post-aprobacion; la version debe volver a revision. */
export function mismaVersionD2(aprobada, actual) {
  return serializarVersionD2(aprobada) === serializarVersionD2(resumenSnapshotD2(actual));
}

export function verificarPasoD2({programacion = {}, accion, actor = {}, fechaHora, versionAprobada, controles = {}} = {}) {
  const errores = [];
  const regla = ACCIONES[accion];
  if (!regla) errores.push('Accion desconocida');
  if (regla && !regla.desde.includes(programacion.estado)) errores.push(`Transicion no permitida desde ${texto(programacion.estado) || 'sin estado'}`);
  const actorId = texto(actor.id);
  const creadorId = texto(programacion.creadoPor);
  if (!actorId) errores.push('Falta identidad autenticada del actor');
  if (!isoValida(fechaHora)) errores.push('Falta fecha y hora de servidor validas');
  if (accion === 'solicitar_revision') {
    if (!controles.prevalidacionOk) errores.push('Prevalidacion incompleta');
    if (!actorId || !creadorId || actorId !== creadorId) errores.push('Solo el creador autenticado puede solicitar revision');
  }
  if (accion === 'aprobar' || accion === 'rechazar') {
    if (!actor.puedeAprobar) errores.push('El actor no tiene permiso de aprobacion verificado');
    if (!creadorId || actorId === creadorId) errores.push('No se permite aprobar o rechazar la propia programacion');
    if (accion === 'aprobar' && !controles.prevalidacionOk) errores.push('La prevalidacion ya no es valida');
    if (accion === 'aprobar' && !controles.sinDuplicados) errores.push('Existen duplicados o la verificacion esta pendiente');
  }
  if (accion === 'activar') {
    if (!actor.puedeActivar) errores.push('El actor no tiene permiso de activacion verificado');
    if (!versionAprobada || !mismaVersionD2(versionAprobada, programacion)) errores.push('La programacion no coincide con la version aprobada');
    if (!controles.sinDuplicados) errores.push('Falta verificacion transaccional de duplicados');
    if (!controles.reglasServidorOk) errores.push('Faltan reglas de servidor verificadas');
    if (!controles.transaccionAtomicaOk) errores.push('Falta transaccion atomica de activacion');
  }
  if (accion === 'finalizar' && !actor.puedeActivar) errores.push('Se requiere permiso para finalizar');
  return {ok: errores.length === 0, errores, estadoSiguiente: errores.length ? null : regla.hacia};
}

/** Simulacion SIN Firebase. La salida NO autoriza ejecutar un updateDoc. */
export function simularPasoD2(entrada = {}) {
  const evaluacion = verificarPasoD2(entrada);
  if (!evaluacion.ok) return { ...evaluacion, simulacion: true, programacion: null };
  const { programacion, accion, actor, fechaHora } = entrada;
  const salida = limpio(programacion);
  salida.estado = evaluacion.estadoSiguiente;
  salida.activo = accion === 'activar' ? true : accion === 'finalizar' ? false : Boolean(programacion.activo);
  if (accion === 'aprobar') {
    salida.versionAprobada = resumenSnapshotD2(programacion);
    salida.aprobadaPor = texto(actor.id);
    salida.aprobadaEn = fechaHora;
  }
  if (accion === 'activar') {
    salida.activadaPor = texto(actor.id);
    salida.activadaEn = fechaHora;
    salida.inicioExigibilidadEn = fechaHora;
  }
  return { ...evaluacion, simulacion: true, programacion: salida,
    evento: {accion, actorId: texto(actor.id), en: fechaHora, de: programacion.estado, a: salida.estado} };
}

/** No penalizar obligaciones cuyo plazo ya vencio al momento de activar. */
export function obligacionExigibleD2({vencimientoEn, activadaEn} = {}) {
  return isoValida(vencimientoEn) && isoValida(activadaEn) && Date.parse(vencimientoEn) >= Date.parse(activadaEn);
}

export function validarRangoD2(p = {}) {
  const inicio = texto(p.inicio), fin = texto(p.fin);
  return diaValido(inicio) && diaValido(fin) && inicio <= fin;
}
