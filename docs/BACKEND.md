# La app y la base de datos

La app **no se conecta directo a MySQL**. Lee y escribe en la base de datos a través del **backend de la intranet** ([backend_intranet_tw](https://github.com/cabonifaz/backend_intranet_tw)), que es el mismo que usa la intranet. Por eso, todo lo que exista en la BD (usuarios, catálogos, clientes, órdenes de servicio…) aparece en la app en cuanto tenga su endpoint.

```
 ┌──────────────┐  HTTPS + JWT  ┌────────────────────────┐   SPs   ┌──────────────────┐
 │  App mobile  │ ────────────► │ backend_intranet_tw    │ ──────► │ MySQL            │
 │ (este repo)  │ ◄──────────── │ .NET 10 · Railway      │ ◄────── │ total_weight_stg │
 └──────────────┘    JSON       └────────────────────────┘         └──────────────────┘
   src/api/*.ts                   Controllers → Casos de uso         database/procedures
```

## Estructura de la app

```
src/
  api/                      Una carpeta = un módulo del backend
    cliente.ts              solicitar(): URL base, token, errores, 401 → cierra sesión
    autenticacion.ts        Login, cierre, cambio de contraseña
    usuario.ts              Datos del usuario (tabla usuario)
    catalogos.ts            Catálogos de tabla_maestra (con cache en memoria)
    menu.ts                 Indicadores del menú (HU-02)
    servicios.ts            Agenda de servicios programados (HU-03)
    mock.ts                 Las mismas funciones con datos de prueba (modo demo)
  hooks/
    useConsulta.ts          Carga datos en una pantalla: datos, cargando, error, recargar
  app/                      Pantallas (cada archivo es una ruta)
docs/
  BACKEND.md                Este archivo: qué usa cada pantalla
```

## Qué datos usa cada pantalla

| Pantalla | Endpoint del back | SP | Tablas |
|---|---|---|---|
| Login | `POST api/movil/autenticacion/iniciar-sesion` | `SP_ObtenerUsuarioPorNombreUsuario`, `SP_IniciarSesionMovil` | `usuario`, `sesion_usuario` |
| Cerrar sesión | `POST api/movil/autenticacion/cerrar-sesion` | `SP_CerrarSesionMovil` | `sesion_usuario` |
| Vigilar sesión única (cada 30 s y al volver a primer plano) | `GET api/autenticacion/me` (el token se valida con `SP_VerificarSesionMovil`) | `SP_VerificarSesionMovil` | `sesion_usuario`, `usuario` |

**Sesión única por usuario:** al ingresar desde otro equipo, `SP_IniciarSesionMovil` cierra la sesión anterior (`motivo_revocacion = 'REEMPLAZADA_POR_OTRO_EQUIPO'`; configurable con `AppMovil__ReemplazarSesionAnterior`, por defecto `true`; con `false` el segundo ingreso se rechaza). El primer equipo recibe 401 con el sobre `{ idTipoMensaje: 1, mensaje }` y el motivo (reemplazada, liberada por el jefe, vencida o acceso desactivado), vuelve al login y lo muestra. Las demoras y llegadas guardadas sin conexión no se borran. SQL: `_aplicar_jefatura_y_sesion_movil.sql`.
| Cambiar contraseña | `POST api/autenticacion/cambiar-contrasena` | `SP_CambiarContrasenaUsuario` | `usuario` |
| Menú (Ruta) · indicadores y Próximo Hit | `GET api/movil/menu/resumen` | `SP_ObtenerResumenMenuMovil` | `orden_servicio`, `os_personal`, `cliente`, `sede_cliente`, `tabla_maestra` |
| Detalle del servicio (HU-04) | `GET api/movil/servicios/{idOs}` | `SP_ObtenerDetalleServicioMovil` | `orden_servicio`, `cliente`, `sede_cliente`, `contacto_cliente`, `contacto_sede`, `requerimiento`, `orden_metrologia`, `alerta_predictiva`, `os_riesgo`, `item_presalida`, `equipo_historial`, `auditoria_evento`, `documento_adjunto`, `programacion`, `programacion_tecnico`, `programacion_equipo`, `programacion_confirmacion`, `os_concepto`, `equipo_cliente` |
| Checklist de pre-salida (HU-04) | `GET api/movil/servicios/{idOs}/checklist` · `PUT …/checklist/{codigo}` | `SP_ObtenerChecklistSalidaMovil`, `SP_MarcarChecklistSalidaMovil` | `checklist_presalida_os`, `os_personal`, `expediente_digital`, `item_presalida`, `alerta_predictiva`, `autorizacion_salida_os` |
| Solicitar autorización (HU-04) | `POST api/movil/servicios/{idOs}/solicitar-autorizacion` | `SP_SolicitarAutorizacionSalidaMovil` | `autorizacion_salida_os`, `requerimiento`, `area_servicio_rq`, `notificacion`, `auditoria_evento` (notifica al Jefe de Servicio Técnico o al Jefe de Metrología según el área de la RQ) |
| Iniciar traslado (HU-04) | `POST api/movil/servicios/{idOs}/iniciar-traslado` | `SP_IniciarTrasladoMovil` | `orden_servicio`, `evento_campo`, `auditoria_evento` |
| Notificaciones (HU-02 / HU-04) | `GET api/movil/notificaciones` · `PUT api/movil/notificaciones/{id}/leida` · `PUT api/movil/notificaciones/leidas` | `SP_ObtenerNotificacionesMovil`, `SP_MarcarNotificacionMovil` | `notificacion`, `autorizacion_salida_os` (las 60 más recientes del token; solo se marcan las propias) |
| Notificaciones push (bandeja del teléfono) | `POST api/movil/push/dispositivo` · `DELETE api/movil/push/dispositivo/{idDispositivo}` (+ proceso `PushNotificacionesWorker` en la API, sin pantalla) | `SP_RegistrarDispositivoPushMovil`, `SP_QuitarDispositivoPushMovil`, `SP_ObtenerDispositivosPushMovil`, `SP_DarDeBajaTokensPushMovil` (y `SP_ObtenerNotificacionesNuevas` para detectar las nuevas) | `dispositivo_push_movil`, `notificacion`, `sesion_usuario` (el worker envía con Expo Push → Firebase solo a quien tiene la sesión de la app vigente; paso a paso en `docs/NOTIFICACIONES_PUSH.md`) |
| Registro de demoras (HU-05) | `GET api/movil/servicios/{idOs}/demoras` · `POST …/demoras` (multipart: `tipo`, `idMotivo`, `duracionMinutos`, `descripcion`, `latitud`, `longitud`, `precisionMetros`, `capturadoEn`, `foto`) | `SP_ObtenerDemorasMovil`, `SP_ObtenerEtaDemorasMovil`, `SP_RegistrarDemoraMovil` | `demora_registro`, `orden_servicio`, `evento_campo`, `tabla_maestra` (MOTIVO_DEMORA_RUTA), `usuario`, `notificacion`, `auditoria_evento` (avisa a Operaciones; la foto se guarda en `demoras/{idOs}/…`) |
| Objetivos y selección de equipos (HU-07) | `GET api/movil/servicios/{idOs}/objetivos?buscar=` · `GET …/equipos/qr?codigo=` · `POST …/equipos/{idOsEquipo}/iniciar\|pausar\|reanudar` (JSON: `motivo` al pausar, `capturadoEn`) · `GET …/equipos/nuevo/opciones` · `POST …/equipos/nuevo` (multipart: `numeroSerie`, `codigo`, `marca`, `modelo`, `idSuministro`, `ubicacion`, `foto`) | `SP_ObtenerObjetivosMovil`, `SP_BuscarEquipoQrMovil`, `SP_CambiarEstadoEquipoMovil`, `SP_ObtenerOpcionesEquipoNuevoMovil`, `SP_RegistrarEquipoNuevoMovil` (reglas en `SP_ArmarObjetivosMovil` y `SP_EvaluarCampoMovil`) | `os_equipo`, `equipo_cliente`, `suministros`, `programacion_equipo`, `equipo_historial`, `evento_campo` (INICIO_TRABAJO, PAUSA, REANUDA), `alerta_predictiva`, `tabla_maestra` (TIPO_INTERVENCION_EQUIPO, MARCA_SUMINISTRO, PARAMETRO_PROGRAMACION), `auditoria_evento`, `notificacion` |
| Registro de llegada y Hard Stop (HU-06) | `GET api/movil/servicios/{idOs}/llegada` · `POST …/llegada/validar` · `POST …/llegada` (JSON: `latitud`, `longitud`, `precisionMetros`, `capturadoEn`) | `SP_ObtenerLlegadaMovil`, `SP_ValidarLlegadaMovil`, `SP_RegistrarLlegadaMovil` (reglas en `SP_EvaluarLlegadaMovil`) | `evento_campo` (LLEGADA con GPS, precisión y distancia), `orden_servicio`, `sede`, `sede_cliente`, `cliente`, `tabla_maestra` (PARAMETRO_PROGRAMACION, TIPO_EVENTO_CAMPO), `auditoria_evento` |
| Seguimiento del técnico (HU-51) | `POST api/movil/servicios/{idOs}/ubicacion` | `SP_RegistrarUbicacionMovil` | `ubicacion_tecnico`, `orden_servicio`, `os_personal` (la app envía la posición cada ~45 s mientras hay un servicio en curso; el SP guarda como máximo una cada 10 s) |
| Viáticos y Gastos (HU-25 / HU-26) · lectura | `GET api/movil/viaticos` | `SP_ObtenerViaticosMovil` (reglas en `SP_ObtenerViaticosUsuarioMovil`) | `gasto_viatico`, `programacion`, `programacion_rendicion`, `orden_servicio`, `cliente`, `sede_cliente`, `tabla_maestra` (CONCEPTO_GASTO, MONEDA), `usuario` |
| Menú de Jefatura único (HU-28) · todos los jefes de área (Servicio Técnico, Metrología, Operaciones…; cargo `jefe_*` o rol supervisor/administrador con área). Correlativos y Recepción en Taller salen bloqueados ("SOLO METROLOGÍA") para los demás | `GET api/movil/jefatura/menu` | `SP_ObtenerMenuJefaturaMovil` | `usuario`, `tabla_maestra` (CARGO_USUARIO, AREA_USUARIO, SEDE_OPERATIVA_TW), `orden_servicio`, `expediente_digital`, `requerimiento`, `area_servicio_rq`, `demora_registro`, `autorizacion_salida_os` |
| Aprobaciones (HU-31) | `GET api/movil/aprobaciones` · `GET/PUT api/movil/aprobaciones/salidas/{idOs}` | `SP_ObtenerAutorizacionesSalida`, `SP_ObtenerChecklistSalidaMovil` (el checklist del técnico), `SP_ResolverAutorizacionSalida` | `autorizacion_salida_os`, `orden_servicio`, `usuario`, `checklist_presalida_os`, `notificacion`, `auditoria_evento` |

**Menú de Jefatura — contadores de las tarjetas y notificaciones del jefe (HU-28, actualización).** `SP_ObtenerMenuJefaturaMovil` suma campos opcionales a la misma respuesta (`null` = sin dato para ese usuario: la app no muestra contador, y cada contador se calcula en su propio bloque, así que si una fuente falla solo ese queda vacío). Se aplica con `_aplicar_jefatura_menu_movil.sql` (sin migración propia; reiniciar la API):

| Tarjeta | Campo | De dónde sale |
|---|---|---|
| Alertas de Campo | `alertasCriticas` | `notificacion` del usuario con `prioridad = 'critica'`, sin leer ni archivar (clasificación del Centro de Notificaciones, migración `102_centro_notificaciones`): error crítico de ensayo (HU-10), servicio detenido y alertas críticas de Control de Campo. Es lo mismo que filtra "Críticas" |
| Informes y Certificados | `informesPorRevisar` | `SP_ArmarBaseInformes` (el mismo cálculo de la bandeja de Revisión Técnica), grupos pendiente de revisión y de precotización; solo con permiso `rt_bandeja` |
| Informes y Certificados | `certificadosPendientes` | `orden_metrologia.estado = 'pendiente_certificado'`; solo Metrología |
| Correlativos | `ticketsCorrelativo` | `ticket_metrologia.estado = 'solicitado'`; solo Metrología (hoy ningún módulo crea tickets: saldrá sin contador hasta entonces) |
| Mi Equipo | `miEquipoTotal`, `miEquipoEnLabores` | técnicos activos del área (misma regla de la Programación: sin jefaturas ni asistentes) y los que hoy tienen una OS en ruta, en ejecución o pausada (`orden_servicio.id_tecnico_principal` u `os_personal`); solo Servicio Técnico y Metrología |
| Agenda del Área | `agendaConflictos` | `SP_ArmarConflictosProgramacion` (HU-39); solo con permiso `prog_bandeja`; en Servicio Técnico y Metrología, los conflictos de técnicos de su área |
| Viáticos y Gastos | `viaticosPorRevisar` | `gasto_viatico` tipo `gasto_solicitado` en estado `pendiente`; solo con `prog_aprobar_reprogramacion` (el Jefe de Operaciones, el único que revisa los gastos) |
| Recepción en Taller · Procedimientos | — | sin fuente de datos todavía: sin contador |

`GET api/movil/notificaciones` trae además `prioridad` y `critica` y tipos nuevos (`ensayo_critico`, `evidencia_forzada`, `equipo_nuevo`, `servicio_detenido`, `alerta_campo`); no muestra las notificaciones archivadas en la intranet. La pestaña Notificaciones del jefe agrega el filtro **Críticas**; al jefe no se le ofrece "Ir al servicio" en los avisos de servicio y demora (ese detalle es del técnico asignado). "Gasto por revisar" de la maqueta no existe aún como notificación: ningún proceso la genera.

**Perfiles de la app (HU-28).** El **rol y el área** del usuario definen el menú: los usuarios con rol **Supervisor o Administrador de cualquier área excepto Servicio Técnico** (Metrología, Operaciones, TI, Gerencia, Comercial…) ven el **menú de Jefatura**; todos los demás (técnicos, metrólogos y usuarios comunes, y todo el personal de Servicio Técnico) ven el menú de campo. No se usa el cargo porque en la ficha de usuario es texto libre. Para entrar a la app, el usuario necesita un *Nombre de usuario (app)*: la ficha de usuario de la intranet muestra esa sección ("Acceso a la App Mobile") para **todas las áreas**. Servicio Técnico la autocompleta con `nombre.apellido`; en las demás áreas queda en blanco y es opcional. Al guardarla el back habilita el canal (`canal_acceso = 'todos'`); en blanco, al editar, quita el acceso y cierra la sesión de la app. El back valida el rol y el área en cada consulta de Jefatura (quien no corresponde recibe 400), así que la app no decide permisos. Para cambiar quién ve Jefatura: `SP_ObtenerMenuJefaturaMovil` y `utilidades/perfil.ts`; las tarjetas por área están en `menu/modulosJefatura.ts` (Metrología tiene las suyas; las demás áreas, las comunes).
- **Filtro por área:** Metrología se filtra por el área de la RQ (`orden_servicio → expediente_digital → requerimiento.id_area → area_servicio_rq.area_usuario`); las demás áreas no tienen área en la RQ y ven el resumen de todos los servicios. Las solicitudes de salida solo las ve y resuelve quien tiene esa facultad (el SP): el supervisor de Metrología (las de su área y las que la RQ no ubica en un área) y la supervisión general (Jefe/Coordinador de Operaciones, supervisor de Operaciones y administradores: todas). El resto entra a Aprobaciones y la ve vacía.
- **Contadores de hoy** (fecha de Lima): programados, en ruta, en ejecución (incluye pausados) y con demora (`demora_registro` de hoy).
- **Aprobaciones:** hoy solo solicitudes de salida (HU-04), con las urgentes primero (el servicio es de hoy). Autorizar exige una **condición** y rechazar un **motivo** (3 a 500 caracteres); el SP notifica al técnico y deja la decisión en `auditoria_evento`. Evidencias forzadas, ensayos con error y gastos entran a la bandeja cuando existan esos módulos.
- **Pendiente:** Panel de Campo, Mi Equipo, Agenda del Área, Certificados por Revisar (HU-33), Correlativos (HU-34), Recepción en Taller, Viáticos y Gastos del jefe y Procedimientos abren "Próximamente". Las notificaciones del jefe (nueva solicitud de salida) llegan a la pestaña Notificaciones y la tarjeta abre la aprobación.

**Viáticos y Gastos (HU-25 / HU-26).** Salen de lo que registra la intranet en *Gestionar Viáticos* (HU-45): al programar, el Jefe de Operaciones asigna un adelanto por técnico y concepto (`gasto_viatico.tipo = 'viatico_asignado'`); el técnico rinde sus gastos (`'gasto_solicitado'`) y el Jefe los aprueba, observa o rechaza. El técnico sale del token: solo ve lo suyo. Un solo endpoint alimenta el menú, la lista de viáticos, la lista de solicitudes y los dos detalles:
- **Depositado:** viático asignado en estado `aprobado` o `rendido` (lo marca Contabilidad); el resto es *pendiente de depósito*.
- **Rendido:** gastos que no fueron rechazados. **Por rendir** = asignado − rendido (nunca negativo).
- **Activo / finalizado:** finalizado = la rendición de esa programación ya se cerró (`programacion_rendicion`); con saldo final = aprobado − asignado → devolución (<0), reembolso adicional (>0) o cuadrado.
- **En revisión:** gastos `pendiente`; **observados:** gastos `observado` (el Jefe dejó un comentario que el técnico debe corregir).
- **Menú:** el módulo "Viáticos y Gastos" muestra el saldo por rendir (viáticos activos) y los gastos en revisión; vienen en el mismo resultado de `GET api/movil/menu/resumen` (`viaticosSaldoPorRendir`, `viaticosActivos`, `gastosEnRevision`, `gastosEnRevisionCantidad`). Si el cálculo falla, el menú se muestra igual con esos números en 0.
- **Pendiente (HU-27):** rendir un gasto, corregir y reenviar uno observado y "Solicitar reembolso" desde la app todavía no existen; requieren guardar la foto del comprobante tomada con la cámara. Los botones "Rendir gasto" y "+" no se muestran hasta entonces.
- Limitación: un viático de una programación **cancelada** no se muestra (la cancelación avisa a Contabilidad en la intranet).

**Checklist con visto bueno (HU-04).** Cuando el jefe autoriza la salida, los obligatorios que seguían pendientes o bloqueados llegan con `estado: "aprobado"` y el detalle "Autorizado por {cargo}"; el ítem de visto bueno trae "Jefe · HH:mm · Condición: …". La regla vive en `ReglasChecklistSalida.Evaluar` (back): `todoConforme` = se puede iniciar (todo cumplido o visto bueno vigente) y la app muestra "Todo conforme · Ya puedes iniciar el traslado a planta". `faltantes` sigue listando lo que estaba pendiente. Al pedir la autorización, el técnico recibe "Solicitud de autorización enviada"; al resolverla, "Autorización de salida aprobada/rechazada" con el jefe, su cargo y la condición o el motivo.

**Notificaciones.** Son las mismas de la campana de la intranet (`notificacion`, canal 5). El SP clasifica el `tipo` por el título (`autorizacion_aprobada`, `autorizacion_rechazada`, `autorizacion_solicitud` para el jefe, `solicitud_enviada`, `gasto_*`, `servicio`, `demora`, `general`); la app solo elige el ícono y el destino (`utilidades/notificaciones.ts`): servicio, aprobación de salida o gastos. En `autorizacion_aprobada` llegan los `pendientesAprobados` con los que el jefe autorizó. Marcar leída es inmediato en la app y se confirma en el servidor; si falla, la siguiente recarga muestra el estado real.

**Demoras en ruta (HU-05).** Dos tipos, excluyentes según el avance del servicio (las reglas viven en `SP_ObtenerDemorasMovil` / `SP_RegistrarDemoraMovil`; la app solo muestra lo que informa `puedeLlegada` / `puedeIngreso`):
- **llegada** (OS `en_ruta`, sin llegada registrada): recalcula la ETA = hora programada + suma de las demoras de llegada.
- **ingreso** (ya llegó a planta, sin iniciar el trabajo): recalcula el inicio previsto = el mayor entre el último inicio recalculado y la hora actual, más la duración. Necesita el evento LLEGADA de la HU-06.
- El motivo sale de `MOTIVO_DEMORA_RUTA` y su **ámbito** (`tabla_maestra.String3`: `traslado`, `ingreso` o `ambos`; vacío = ambos). La duración es de 1 a 480 minutos; la hora la pone el servidor; el GPS es obligatorio (no 0,0, precisión de 0 a 5000 m); la foto es opcional, JPEG de hasta 5 MB y solo de la cámara.
- Repetir el mismo registro en 20 segundos no duplica la demora. Cada registro avisa a Operaciones (supervisor/administrador del área o jefe/coordinador de operaciones; si no hay, a los administradores) y deja la auditoría.
- **Sin conexión.** La pantalla funciona igual: usa lo último guardado en el teléfono (motivos, ETA, demoras) y, si no se puede enviar, la demora queda en el teléfono con su hora (`capturadoEn`, UTC), GPS y foto, y se envía sola al abrir la app, al volver a ella y cada 30 s mientras haya pendientes (`api/colaDemoras.ts`, `MonitorCampo`). El SP respeta esa hora solo si no es futura (tolerancia 5 min) ni tiene más de 24 h; una demora que llega más de 2 min después de ocurrir se marca *diferida*, queda con la hora en que ocurrió y se avisa a Operaciones "sin conexión, reportada HH:mm". Si el envío se repite porque la respuesta no llegó al teléfono, el SP lo reconoce (`repetida`) y no duplica ni avisa de nuevo.
- Lo pendiente sobrevive al cierre de sesión y se envía cuando el mismo técnico vuelve a entrar. Si el servidor rechaza una (la OS ya cambió de estado), se descarta y se avisa con el motivo; si una foto no logra subir tras 3 intentos con conexión, la demora se registra sin ella y se avisa. Sin conexión el panel de impacto ya incluye lo pendiente y la lista lo marca "POR ENVIAR".
- La foto de la cámara se toma con un tamaño razonable (Android: el 4:3 más grande de hasta 1920 px, calidad 50 %): una foto de varios MB falla al subirse con señal débil o contra el límite del servidor (6 MB por petición).
- La app muestra el impacto estimado mientras se escribe la duración (`utilidades/demoras.ts`) y, al registrar, la ETA o el inicio anterior y el nuevo, lo acumulado, el GPS y a cuántas personas se avisó.

**Llegada a planta y Hard Stop (HU-06).** El técnico confirma su llegada con el GPS de su teléfono; el back decide, la app solo muestra:
- **Qué se captura:** solo el GPS, la precisión (± m) y la hora. La hora la pone el servidor, salvo una llegada guardada sin conexión (el teléfono manda `capturadoEn`; solo se respeta si no es futura ni tiene más de 24 h).
- **Regla (`SP_EvaluarLlegadaMovil`, una sola vez):** la referencia es la coordenada de la sede del cliente (`sede.latitud/longitud`; si no tiene, la llegada ya registrada de la OS, igual que la bandeja de Seguimiento). Radio permitido `LLEGADA_RADIO_METROS` (200 m) y precisión máxima `LLEGADA_PRECISION_MAX_METROS` (100 m), configurables en `PARAMETRO_PROGRAMACION`. Resultados: `valida` (dentro del radio), `fuera_rango` (no deja confirmar), `precision_baja` (GPS muy débil: no deja confirmar), `sin_referencia` (la planta no tiene coordenada: se registra sin validar la distancia y el evento lo deja anotado).
- **Registrar (`SP_RegistrarLlegadaMovil`):** vuelve a evaluar el mismo GPS (nunca confía en la validación de la app), exige la OS **en ruta** (traslado iniciado) y es idempotente por viaje (repetir el envío responde éxito con la ya registrada). Escribe lo mismo que el cambio manual "llegada" del Asistente: evento `LLEGADA` (GPS, precisión, distancia), `orden_servicio.hora_llegada_real` y `latitud/longitud_llegada`; la OS sigue "en ruta" (la bandeja la muestra "en planta") y pasa a "en ejecución" al iniciar el trabajo.
- **Ubicación de la planta en pantalla (sin cambios de contrato):** junto al GPS del técnico, "Registrar llegada" muestra la sede, su dirección, la coordenada de la planta (`referencia` de `GET …/llegada`), el radio permitido, la **distancia en vivo** a la planta (calculada en el teléfono con lo ya cargado, también sin conexión) y un enlace "Abrir en el mapa" (`geo:` en Android, Apple Maps en iOS; `Linking`, sin librerías nativas). Sin coordenada: "La sede no tiene coordenadas registradas". Lógica en `utilidades/llegada.ts`.
- **Hard Stop:** sin llegada registrada (en el servidor o confirmada sin conexión y aún sin enviar) los objetivos quedan bloqueados con un candado rojo "Sin marca de llegada". La app lo decide con la llegada de HU-06 antes de pedir los objetivos, y el back de HU-07 lo vuelve a exigir (`SP_EvaluarCampoMovil`): sin llegada no entrega objetivos, no deja iniciar / pausar / reanudar y no deja registrar un equipo nuevo.
- **Sin conexión:** se valida en el teléfono con la última planta guardada y la llegada se guarda y se envía sola (`api/colaLlegadas.ts`), **antes** que las demoras (una demora de ingreso a planta necesita la llegada registrada). El back rechaza (y la app avisa) si, con el mismo GPS, no habría sido válida.

**Objetivos y selección de equipos (HU-07).** Un **objetivo = un equipo de la OS** (`os_equipo`): los confirmados en la programación vigente (si no hay selección, todos los de la OS) más los que el técnico registró en campo. El back decide todo, la app solo muestra:
- **Estados** (`SP_ArmarObjetivosMovil`, una sola vez): `por_iniciar`, `en_ejecucion` (EJECUTANDO), `pausado` (PAUSADO), `completado` y `observado`. El contador **Observados** suma los observados y las pausas que esperan a un supervisor (`pausa_requiere_aprobacion`: esas NO se reanudan, el botón sale bloqueado con "Esperando aprobación de supervisor"). Las columnas nuevas de `os_equipo` (migración 98) guardan el inicio, el tiempo acumulado, la pausa y quién lo trabaja; `estado_ejecucion` (la que lee el Seguimiento Operativo) se mantiene sincronizada.
- **Tarjeta:** "N. MC · 60 min" = sigla y minutos estimados del tipo de intervención (`TIPO_INTERVENCION_EQUIPO`: `String3` = sigla, `Num2` = minutos; sin dato vale el parámetro `OBJETIVO_MINUTOS_POR_DEFECTO`, 60), nombre del equipo (descripción de su suministro), "SN … · COD …" (N/S y código del cliente), "— FALTA EQUIPO/INSTRUMENTO —" si no tiene N/S, "Iniciado …", barra de avance y "Ver detalles" (modificación anterior y actual: `equipo_historial` + cambios de estado de la app).
- **Bloqueado** (no se puede seleccionar): equipo inactivo o "En Evaluación". **Tiempo real** = lo trabajado sin contar las pausas.
- **Acciones** (`SP_CambiarEstadoEquipoMovil`): "Seleccionar equipo e iniciar" / "Trabajar en el equipo" = iniciar; Pausar exige motivo (3 a 300 caracteres); Reanudar. Un técnico trabaja en **un solo equipo a la vez** (en toda la app, no solo en esta OS). El primer equipo iniciado pasa la OS a "en ejecución" y registra el evento `INICIO_TRABAJO`; pausar y reanudar registran `PAUSA` y `REANUDA` (el Seguimiento Operativo los lee). Repetir una acción ya aplicada responde éxito sin duplicar nada. Cada cambio queda en `auditoria_evento` (entidad `os_equipo`).
- **Buscar y escanear:** la lista se filtra en el teléfono por N/S, código, COD TW, marca, modelo, ubicación o tipo (sin comodines; también sin conexión). El QR o código de barras se compara con el N/S, el código del cliente o el COD TW (exacto, o un texto más largo —una URL— que contenga el COD TW o el código del cliente de 5 o más caracteres): solo se acepta un equipo de la lista de la OS; si no, la app ofrece registrarlo como equipo nuevo.
- **Equipo nuevo (NEW)** (`SP_RegistrarEquipoNuevoMovil`): N/S, código, marca (catálogo `MARCA_SUMINISTRO`), modelo, tipo de equipo (suministro activo de clase equipo / instrumento / pesa), ubicación y **foto de la placa** (solo cámara, JPEG, hasta 5 MB), todo obligatorio. Crea el equipo en `equipo_cliente` en estado **borrador** (pendiente de aprobación) con un **COD TW provisional `NEW-000123`** (la intranet asigna el definitivo `EQ-TW-AAAA-NNNN` al aprobar), marcado `registrado_en_campo` con la OS y la foto. Si el equipo ya existe en el maestro del cliente (mismo N/S + marca + modelo) NO se duplica: se agrega a la OS. Avisa por notificación a los supervisores/administradores del área del técnico y a su jefe (si no hay, a los administradores). Exige conexión (sube la foto); "Registrar y seleccionar" lo registra y empieza a trabajar en él.
- **Sin conexión:** la lista se guarda con cada lectura y se muestra la última (con su hora); iniciar, pausar y reanudar se guardan en el teléfono con la hora en que se tocó el botón y se envían solos, **en orden**, al volver la señal (`api/colaEquipos.ts`, `MonitorCampo`: después de las llegadas y las demoras). El back usa esa hora para el tiempo trabajado y reconoce una acción repetida. La app no guarda lo que sabe que el back rechazará (otro equipo en ejecución, motivo faltante…); si el servidor rechaza una acción guardada se descarta, se avisa y se descartan las siguientes del mismo equipo. Una acción espera a que se envíe la llegada del mismo servicio. Los objetivos solo se pueden cargar por primera vez con conexión y con la llegada ya registrada (el Hard Stop impide pedirlos antes).
- **Pendiente de otras HU:** "Trabajar en el equipo" abre el registro del trabajo (mediciones y evidencias) y aún no existe: la app avisa que se habilita en la siguiente etapa. La pausa por supervisión (`pausa_requiere_aprobacion`) y la aprobación del equipo nuevo las resuelve la intranet.

**Trabajo en el equipo y variables ambientales (HU-08 / HU-09).** `GET api/movil/servicios/{idOs}/equipos/{idOsEquipo}/trabajo` (`SP_ObtenerTrabajoEquipoMovil`) y `PUT …/variables-ambientales` (`SP_GuardarVariablesAmbientalesMovil`, migración 99):
- **Cabecera:** servicio (sigla y tipo de intervención del equipo; si no tiene, el tipo de servicio de la OS), equipo, T. estimado / T. real y **tipo de orden según la RQ**: el área de la RQ (`area_servicio_rq`) da OS (servicio técnico) u OM (metrología). Exige la llegada registrada (Hard Stop) y el equipo iniciado.
- **Las 5 etapas** (reglas solo en el SP): variables ambientales, registro fotográfico, ensayos y calibración, cabecera del informe, correlativo y certificado; estado `conforme | en_curso | pendiente | bloqueado`. **Ensayos y Calibración queda bloqueada hasta guardar las variables.** "Finalizar trabajo en equipo" se habilita con las 5 conformes. Hoy solo la etapa de variables tiene pantalla (`disponible`); las demás avisan que se habilitan más adelante.
- **Variables (HU-09):** temperatura (−20 a 60 °C) y humedad (0 a 100 %) obligatorias; procedencia opcional ("N.I" por defecto). **Fecha y hora las pone el servidor** (UTC en `variable_ambiental.registrado_en`, se entrega en hora de Lima). Una fila vigente por OS + equipo (`id_os`, `id_equipo`, `procedencia` nuevas; `id_om` ahora opcional): guardar otra vez la actualiza y deja lo anterior en `auditoria_evento`. Solo con el equipo EN EJECUCIÓN. Guardar exige conexión; la pantalla del trabajo sí se ve sin conexión con lo último guardado.

**Ensayos y Calibración (HU-10).** `GET|PUT api/movil/servicios/{idOs}/equipos/{idOsEquipo}/ensayos` y `POST …/ensayos/llamada` (`SP_ObtenerEnsayosMovil`, `SP_GuardarEnsayosMovil`, `SP_RegistrarLlamadaEnsayoMovil`; reglas en `SP_ContextoEnsayoMovil`, `SP_EmpEnsayoMovil` y `SP_ContactoEncargadoEnsayoMovil`; migración 100):
- **Acceso:** llegada registrada (Hard Stop), equipo en ejecución (para guardar) y las variables ambientales guardadas (HU-09). Las especificaciones salen de `equipo_cliente`: clase de exactitud, alcance máximo, d y e (texto → número: "80,000" son miles, "0,5" es decimal; e = división de verificación, si no tiene, d). Sin clase o sin e no se puede evaluar.
- **Decimales en I:** solo si la división de verificación e (en kg) los tiene; con e entera el campo admite solo enteros (ensayos y prueba de las fallas). La app lo limita al escribir y `SP_GuardarEnsayosMovil` / `SP_GuardarCabeceraInformeMovil` lo vuelven a validar. Sin e registrada no se restringe. La carga L no cambia.
- **Qué digita el técnico:** solo la carga (L) y la indicación (I). **El servidor calcula** el error E = I − L, el EMP y la conformidad (|E| ≤ EMP); la app repite el cálculo solo para responder al instante.
- **EMP** (verificación inicial, OIML R76): ±0,5 e, ±1 e o ±1,5 e según las divisiones de la carga (m = L / e): clase I hasta 50 000 e y 200 000 e; II hasta 5 000 e y 20 000 e; III hasta 500 e y 2 000 e; IIII (IV) hasta 50 e y 200 e. Coincide con la maqueta (clase III, e = 20 kg: 10 000 → ±10, 20 000 → ±20, 40 000 → ±20, 80 000 → ±30).
- **Pesaje y excentricidad:** pesaje con cargas sugeridas (12,5 %, 25 %, 50 % y 100 % de la capacidad); excentricidad con cargas desplegables (1/3 y 2/3 de la capacidad), se agregan y se quitan. Posiciones según la **forma del plato**: rectangular y circular 5, triangular 4 (la 1 es el centro). Se guarda en `informe_ensayo` (`grupo` = carga de prueba, `critico`) y en un `informe_tecnico` en **borrador** (número provisional `BRR-…`; el definitivo lo asigna la generación del informe), que luego lee la Cabecera del informe.
- **Error crítico** = lectura fuera del EMP. Acciones: corregir la lectura, repetir el ensayo, **llamar** al encargado del área según la RQ (jefe del área con teléfono; queda registrada en `auditoria_evento`) o **guardar de todas formas** con un motivo (3 a 300 caracteres): se guarda, el ensayo queda marcado con error (`error_critico_motivo`) y se notifica al encargado (si no hay, a los administradores). "Finalizar ensayo" exige todo completo y, con error crítico, ese motivo; guardar de nuevo la reabre ("Editar lecturas").
- **Guardar exige conexión** (es un dato metrológico): las lecturas se ven sin conexión con lo último guardado.
- **Posiciones de excentricidad según el tipo de equipo** (informe de mantenimiento, OS; la OM no cambia): una posición por celda de carga. Unicelda = 1, Plataforma = 4 y Camiones = la «Cantidad de celdas» del Detalle Serv. (1 a 12, ahora se guarda en `detalle.formato.cantidadCeldas`); el resto de tipos (laboratorio, sobremesa, determinadora, otros) conservan las de la forma del plato (5, o 4 en triangular). La app lo calcula con `posicionesPorTipo` y lo envía en `posiciones` del `PUT …/ensayos` (el SP lo lee del JSON de lecturas, 1 a 12, sin cambiar su firma); el dibujo del plato muestra un punto por celda. La hoja «Cabecera del informe» (PDF del servidor y de la app) usa la misma regla: tabla con esas columnas (en filas de hasta 6) y croquis con un punto por celda. Ensayos se actualiza solo en cuanto cambia el tipo o la cantidad de celdas en la cabecera, aunque no se haya guardado (`utilidades/posicionesEnEdicion`); con una posición por celda no se muestra «Forma de plato». Un tipo sin celdas no borra las celdas (mV) ya guardadas.
- **Corregir capacidad, d y e:** `PUT …/ensayos/especificacion` (`SP_AjustarEspecificacionEquipoMovil`, migración 158). En Ensayos y Calibración las tarjetas Cap. máxima, d y e se tocan para editarlas (solo con el equipo en ejecución). El servidor guarda el cambio en el equipo (`equipo_cliente.alcance_maximo`, `division_minima`, `division_verif`; la intranet lo muestra en sus campos), marca `especificacion_ajustada_en_campo = 1` (con la marca la capacidad del equipo manda sobre la del suministro, `SP_PesosEquipo`), deja constancia en `auditoria_evento` (`ajustar_especificacion_campo`, con el valor anterior y el nuevo) y **avisa a Jefatura** (`notificacion` a los aprobadores del área de la OS, `SP_ArmarAprobadoresOsMovil`; si no hay, a los administradores). Valores en kg, mayores que 0, hasta 4 decimales y d ≤ e ≤ capacidad (la app y el servidor lo validan). Aplica también a equipos bloqueados para certificación: la alerta es el control. Los ensayos ya guardados conservan su error y EMP hasta volver a guardarlos. Exige conexión.
- **Decimales de la indicación I:** d y e limitan los decimales de I (la mayor escala de las dos: e = 0,05 → hasta 2; e entera y d entera → ninguno). La app recorta lo que se escribe y lo avisa; `SP_GuardarEnsayosMovil` y `SP_GuardarCabeceraInformeMovil` lo vuelven a validar (`_aplicar_decimales_indicacion.sql`, sin cambiar firmas).
- **Carga rodante (balanzas de camiones):** pestaña «Carga rodante» en Ensayos y Calibración (solo si el tipo de equipo es Camiones). Tres filas fijas (Inicio, Medio, Final) con la carga L y la **indicación de salida I** (no hay entrada). `PUT …/ensayos` acepta `rodante: [{carga, indicacion}]` (hasta 3, en orden; sin la clave no se toca lo guardado) y `GET …/ensayos` devuelve `rodante: [{orden, carga, indicacion, error, emp, resultado}]`. Se guarda en `informe_carga_rodante` (migración 159; no usa `informe_ensayo`, cuyo `tipo` es un ENUM que lee la intranet). El servidor calcula error, EMP y conformidad como en pesaje y aplica el mismo límite de decimales (d y e). Para finalizar el ensayo de un camión la app exige las 3 filas. La hoja «Cabecera del informe» imprime la tabla «ENSAYO DE CARGA RODANTE» en blanco para llenarla a mano.
- **Corregir correlativo y responsable (Jefe de Metrología):** `PUT api/movil/correlativos/jefatura/tickets/{idTicket}` con `{correlativo?, idResponsable?}` (`SP_EditarCorrelativoMovil`, migración 160). Solo con el ticket en estado «asignado» y sin usar: si el informe del equipo o un certificado subido ya lleva ese N° se rechaza. El número nuevo debe ser CC-0000-AAAA del año actual y no estar emitido (el anterior queda sin emitir). El responsable es un usuario activo de Metrología (técnicos, sin jefaturas) o el técnico solicitante; al asignar el correlativo queda el técnico solicitante. Se avisa al técnico y queda en `auditoria_evento`. El panel (`GET …/jefatura`) trae `idResponsable`/`responsable` por ticket y `responsables` (la lista para elegir). **El responsable es el que sale en los PDF:** `Datos.tecnico` de la cabecera del informe (hoja de cabecera y certificado) y «Técnico responsable» del informe técnico que recibe el cliente. El correlativo corregido también es de formato libre (≤ 20 caracteres); el técnico y la subida del certificado (`SP_GuardarCertificadoMovil`, `SP_GuardarCertificadoOmEquipo`) aceptan cualquier correlativo emitido.

**Registro fotográfico, validación IA, evidencia forzada y microvideo (HU-11 / HU-12 / HU-13).** `GET|POST api/movil/servicios/{idOs}/equipos/{idOsEquipo}/evidencias`, `POST …/{id}/forzar` y `GET …/{id}/archivo` (`SP_ObtenerEvidenciasMovil`, `SP_RegistrarEvidenciaMovil`, `SP_ForzarEvidenciaMovil`, `SP_ObtenerArchivoEvidenciaMovil`; reglas en `SP_ContextoEquipoMovil`, `SP_CatalogoEvidenciasMovil` y `SP_ResumenEvidenciasMovil`; migración 101):
- **9 evidencias** por equipo: Placa de identificación (*), Inicial (*), Encendido (video), Desmontaje, Abierto, Prueba, Final, Informe (foto del informe a mano, varias hojas) y QR. "Guardar y volver" exige las 9 completas; la etapa "Registro fotográfico" del trabajo en el equipo sale de `SP_ResumenEvidenciasMovil` (N de 9, forzadas).
- **Informe físico:** la foto del informe a mano (evidencia `informe`) solo se pide si el servicio lleva informe físico. Lo decide la respuesta del cliente a la programación (intranet: «¿El servicio tendrá informe físico?» al registrar «Aceptó», `POST api/operaciones/programacion/programaciones/{id}/respuesta-cliente` con `informeFisico`; se guarda en `programacion_confirmacion.informe_fisico` y en `orden_servicio.informe_fisico`). NULL o sí = obligatoria como siempre; **no** = `SP_ResumenEvidenciasMovil` la quita del catálogo (8 evidencias en vez de 9, también en el avance del trabajo en el equipo y el Hard Stop de cierre), `SP_RegistrarEvidenciaMovil` la rechaza y la cabecera del panel trae `informeFisico = false` (la app muestra un aviso y no dibuja la tarjeta). Script: `_aplicar_informe_fisico_movil.sql` (migración 125).
- **Lectura con IA del informe a mano:** `GET/POST api/movil/servicios/{idOs}/equipos/{idOsEquipo}/informe-fisico/lectura` (`SP_ObtenerLecturaInformeFisicoMovil`, `SP_ObtenerHojasInformeFisicoMovil`, `SP_GuardarLecturaInformeFisicoMovil`; tabla `lectura_informe_fisico_movil`, migración 130; script `_aplicar_lectura_informe_fisico.sql`). Lee informes a mano de distintos formatos guiándose por sus rótulos, sin cargas ni valores fijos (p. ej. el formato de campo «Cabecera del informe»). La IA solo propone: en Ensayos el técnico elige «Después» (por defecto) o «Antes», revisa y guarda; llenar a mano sigue igual. Temperatura y humedad solo se leen si están escritas en la hoja (algunos formatos no tienen casillas). Se pide la lectura al tomar la foto, al enviarse una tomada sin señal y con «Leer del informe».
- **Fotos adicionales** (opcionales): sección debajo de las 9, hasta 20 por equipo. Se suben con el mismo `POST …/evidencias` con `codigo = adicional` (el SP les asigna el número), **no pasan por la IA** (quedan `omitida`) y **no cuentan** en "N de 9 completas" ni en "Guardar y volver". El panel (`GET …/evidencias`) devuelve además `adicionales` (id, número, hora); `DELETE …/evidencias/adicionales/{idEvidencia}` (`SP_QuitarEvidenciaAdicionalMovil`, borrado lógico, solo con el equipo en ejecución) las quita. Sin señal se guardan en el teléfono como las demás y se acumulan (no se reemplazan). Las ve la revisión de informes (HU-33) y la intranet como "Evidencia" con la etapa `adicional`. Script: `_aplicar_fotos_adicionales_movil.sql`.
- **Videos adicionales** (opcionales, hasta 5 s, sin tope): mismas reglas que las fotos adicionales. Van en el mismo `POST …/evidencias` con `codigo = video_adicional` (`archivo` MP4 + `cuadro` JPEG + `duracionSeg`); no pasan por la IA, aceptan comentario, se quitan con `DELETE …/evidencias/adicionales/{id}` y sin señal quedan en cola. El panel los devuelve en `videos` (aparte de `adicionales`). En la intranet y en la revisión del Jefe salen como «Video adicional N»; en el PDF del cliente va su cuadro. Requiere `database/_aplicar_videos_adicionales.sql`.
- **Comentario por foto** (opcional, hasta 200 caracteres; las fotos del panel —incluida la del QR— y las adicionales —también los videos adicionales—, no el microvideo de encendido): `PUT …/evidencias/{idEvidencia}/comentario` con `{ comentario }` (vacío lo borra; `SP_ComentarEvidenciaMovil`, solo con el equipo en ejecución). Se guarda en `evidencia_fotografica.descripcion`, así que sale en el detalle del informe técnico de la intranet, su PDF, la revisión de Jefatura y el Seguimiento Operativo. El panel devuelve `comentario`. Sin señal se escribe sobre la toma en cola y viaja en el campo `comentario` del `POST …/evidencias`; el comentario de una foto ya enviada exige conexión. Cada toma nueva empieza sin comentario. Script: `_aplicar_comentario_fotos_movil.sql`.
- **QR del equipo como foto:** la evidencia `qr` se lee con el escáner de siempre, que al detectar el código toma además la foto de la etiqueta; ambos van en el mismo `POST …/evidencias` (`archivo` y `qrTexto`). La IA revisa la foto y lee el código o la serie impresos (no decodifica el QR); `SP_RegistrarEvidenciaMovil` decide si corresponde al equipo. Rechazada se puede forzar con motivo, como cualquier foto; sin señal queda en cola. La intranet (registro de informe) sigue enviando solo el texto. Script: `_aplicar_qr_foto_movil.sql`.
- **Solo cámara:** la app no usa galería. El back exige JPEG (fotos, hasta 6 MB) o MP4 (video, hasta 15 MB, con su cuadro JPEG); guarda cada **intento** en `evidencia_fotografica` (`codigo`, `pagina`, `intento`, `vigente`, GPS y hora) y el último reemplaza al anterior.
- **IA (HU-11):** Gemini (`Gemini__ApiKey`, el mismo de los asistentes de la intranet) valida cada foto: aprobada o rechazada con su motivo y sugerencia, y lee lo que corresponda (datos de la placa, legibilidad y firma del informe, display del encendido). **Sin API key o si la IA falla la evidencia queda "omitida" (SIN VALIDAR): se guarda y cuenta como completa; no bloquea al técnico.** Placa: si la serie leída no coincide con la del equipo, la toma se rechaza (regla en `SP_RegistrarEvidenciaMovil`). QR: debe ser el del equipo (N/S, código del cliente o COD TW).
- **Forzar (HU-12):** una toma rechazada se acepta con un motivo escrito (3 a 300 caracteres). Queda FORZADA (conserva el rechazo de la IA), suma a `tecnico_scorecard.foto_override_count` del mes, deja el registro en `auditoria_evento` y avisa a Jefatura (encargado del área según la RQ; si no hay, administradores). "Ver detalles": motivo, rechazo de la IA, quién, cuándo e intentos previos.
- **Microvideo de encendido (HU-13):** de 3 a 5 s, sin audio; al terminar la app toma un cuadro del display y la IA decide "Display detectado" o "No se detectó el display" (grabar de nuevo o forzar). **El GPS y la hora (UTC y local) se guardan con el video y se muestran sobre la imagen al grabar, pero no se queman dentro del archivo.**
- **Capturar con señal** sube el archivo y espera a la IA. **Sin señal** la toma (foto o microvideo, con su hora y GPS) se guarda en el teléfono (`api/colaEvidencias.ts`; archivos en la carpeta de documentos de la app) y se envía sola, en orden, al volver la conexión (`MonitorCampo` cada 30 s, al abrir la app y con "Enviar ahora"). La regla de la HU no cambia: la IA valida en el servidor; mientras esté en cola la evidencia se ve "EN COLA" y **no cuenta como completa** ("Guardar y volver" sigue bloqueado). Si la IA la rechaza al enviarla, se avisa y el técnico la repite o la acepta con motivo (HU-12). El servidor conserva la hora original de la toma si es de las últimas 24 h. El panel se ve sin conexión con lo último guardado.

**Panel de Campo en tiempo real y Seguimiento del servicio (HU-29 / HU-30, Jefe de Área).** Todo bajo `api/movil/jefatura/…` (mismo controlador del menú). Quién lo ve y qué servicios: **la misma regla del menú de Jefatura** (`SP_ResolverJefaturaMovil` = área del jefe; `SP_ArmarAlcanceJefaturaMovil` = área de la RQ para Servicio Técnico y Metrología, las demás áreas ven todo; el menú y estas pantallas comparten ambos SP). Los servicios, su estado, el GPS y las alertas salen del motor de la bandeja de Seguimiento Operativo de la intranet (HU-51/52, `SP_ArmarSeguimientoOperativo`): la app no calcula nada, solo muestra.
- `GET panel-campo` → `SP_ObtenerPanelCampoMovil`: KPIs de hoy (en ruta · ejecución · demora · incidencia · finalizados), un pin por técnico (último GPS de `ubicacion_tecnico`, color por estado) y las alertas críticas primero (error crítico de ensayo de HU-10 = `informe_tecnico.error_critico_motivo`; demoras e incidencias del día; alertas automáticas de la bandeja). Se recarga solo cada ~30 s (`SEG_REFRESCO_SEGUNDOS`) y al deslizar; sin conexión muestra lo último guardado.
- `GET servicios?filtro=activos|demora|incidencias|finalizados&busqueda=` → `SP_ObtenerServiciosJefaturaMovil`: "Servicios activos" (búsqueda por OS, cliente, RUC o técnico, máx. 100 caracteres; chips con contadores sobre todo el alcance; máx. 100 servicios). **Avance %** = estimación por hitos (0 · 15 en ruta · 30 en planta · 30+60×equipos ejecutados/equipos · 100), no un dato medido.
- `GET servicios/{idOs}` → `SP_ObtenerServicioJefaturaMovil`: técnico (con el teléfono de su ficha para llamarlo), estado, hora programada, llegada, **SLA = puntualidad de llegada** (estimación: 100 % si llegó a tiempo; baja con el atraso sobre la duración estimada, mínimo 60 min; sin llegada = vacío), hitos (asignado y autorizado, en ruta, demoras, llegada con "GPS válido a N m" de HU-06, trabajo en el equipo = equipos ejecutados, informe) y las opciones del cambio de estado. 
- `GET servicios/{idOs}/ruta` → `SP_ObtenerRutaServicioJefaturaMovil`: última posición, recorrido GPS (máx. 120 puntos), **velocidad** entre las dos últimas posiciones (vacía si no hay datos suficientes), **ETA** (la recalculada por la última demora, `demora_registro.eta_recalculada`, o la esperada de la bandeja), **distancia en línea recta** a la planta, la última demora registrada y los eventos en ruta.
- `POST servicios/{idOs}/estado` y `POST servicios/{idOs}/aviso-cliente` → `SP_RegistrarSeguimientoJefaturaMovil`, que valida el alcance y **delega en `SP_RegistrarAsistenteServicioRuta` (HU-53)**: solo avanzar de estado, motivo del catálogo `MOTIVO_CAMBIO_MANUAL`, comentario de 10 a 1000 caracteres, hito del técnico, historial con usuario y hora (`registro_asistente`, `auditoria_evento`), aviso a Jefatura. Exige los permisos del seguimiento operativo (`seg_registrar` y `seg_bandeja`; si no los tiene, la app lo dice). El aviso al cliente **no envía nada**: deja constancia (nota del seguimiento) y la app ofrece compartir el mensaje o llamar al contacto en planta.
- **Mapa esquemático:** sin librería de mapas (requeriría claves y una app nueva): pines y ruta en proporción a latitud/longitud; "Abrir en Maps" abre la ruta en la app de mapas del teléfono. Script de aplicación: `_aplicar_panel_campo_movil.sql` (aplicar después de `_aplicar_jefatura_menu_movil.sql`).


**Asistente IA y Procedimientos (HU-19).** `api/movil/asistente/…` (`inicio`, `equipos`, `consultas`, `consultas/{id}`, `consultas/{id}/valoracion`, `consultas/{id}/fuentes/{n}`, `voz`, `guardados`); la app usa `src/api/asistente.ts` y, para lo guardado en el teléfono, `src/api/guardadosAsistente.ts`. Pantallas: `asistente.tsx` (inicio y chat), `asistente-fuente.tsx` ("Fuente consultada") y `asistente-guardados.tsx` ("Guardados"); la pestaña Asistente queda marcada en las tres.
- **Contexto:** el equipo en trabajo del técnico (uno a la vez); "Cambiar" abre la lista de equipos de sus órdenes (`GET …/equipos`). Sin equipo en trabajo la app pide elegir uno. Consultar un manual no registra trabajo: no exige el Hard Stop de llegada.
- **Respuestas con fuente:** el back responde SOLO con los documentos oficiales del equipo (manual del suministro y PDF aprobado de los procedimientos del servicio). Cada respuesta trae advertencia de seguridad, pasos y la fuente (documento, sección, página, fragmento citado). Si el tema no está, `encontrada = false` y se dice (no se inventa). `verificada` indica si el back encontró el fragmento en el PDF: la app muestra "Verificada en el PDF" o "No verificada: confírmalo en el manual" (sin etiqueta si el PDF no tiene texto).
- **Consulta por texto, sugerencias o voz.** Las sugerencias salen de `inicio` (catálogo + procedimientos del equipo) y se envían como "Ajuste de excentricidad PBA430". La voz graba hasta 30 s con `expo-audio`, sube el audio a `POST …/voz` (la IA del servidor lo transcribe y no lo guarda) y muestra el texto entre «» para "Enviar consulta" o "Cancelar". Diferencia con la maqueta: la transcripción aparece al terminar de grabar, no en vivo (no hay reconocimiento de voz nativo). El módulo se carga con `require` en try/catch: si la app instalada no lo trae, el micrófono avisa "La voz estará disponible con la próxima versión instalada de la app" y nada se rompe.
- **Guardados (sin conexión):** "Guardar offline", "Fragmento" y "Descargar sección" guardan la respuesta o el **fragmento citado como texto** (no se recorta un PDF) en un archivo JSON por técnico en la carpeta de documentos de la app y, con señal, en el servidor (`POST …/guardados`). Guardar es local primero: sin señal queda "pendiente" y se envía sola (al abrir Guardados y desde `MonitorCampo`). No duplica (clave tipo + consulta + fuente). Eliminar quita la copia del teléfono y, con señal, la del servidor. Lo guardado desde otro equipo se trae al sincronizar. Sin el módulo de archivos solo se guarda en memoria y Guardados lo avisa.
- **Offline:** consultar, transcribir y valorar exigen conexión (usan la IA); Guardados, abrir un guardado y su fuente se leen sin conexión. `inicio` se ve sin conexión con lo último guardado. Un fallo de red al consultar muestra el "Detalle técnico" real (`ErrorApi.detalleTecnico`).

**Qué ve el Seguimiento Operativo de la intranet (HU-51 a 54).** Todo sale de lo que envía la app, sin tablas nuevas para la bandeja:
- **Ruta y señal GPS:** las posiciones de `ubicacion_tecnico` (la app las envía cada ~45 s con velocidad y altitud cuando el teléfono las da, solo con la app en primer plano) dibujan la ruta del día, la última ubicación, "pérdida de contacto" y "GPS parado".
- **Llegada:** el evento LLEGADA es el hito "Llegada confirmada" del mapa y pasa el servicio a "en planta".
- **Demoras:** cada demora de la app trae su **momento** (`Momento`: "En ruta (llegar a planta)" o "Ingreso a planta"), su GPS (pin en el mapa: 5.º resultado de `…/mapa`) y su impacto. En el timeline aparece como "Demora en ruta: …" / "Demora en ingreso a planta: …". El servicio pasa a "con demora" y el próximo hito esperado se corre con la ETA recalculada (las demoras de ruta mueven la llegada esperada; las de ingreso, el inicio).
- **Nota:** la pantalla de Seguimiento Operativo de la intranet (Angular) todavía trabaja con datos de ejemplo (`USAR_MOCK`); los endpoints reales ya existen (`api/operaciones/seguimiento/...`).

**GPS y seguimiento (HU-51).** Al entrar con su sesión, el técnico (no el perfil de Jefatura) pide el permiso de ubicación y, si el GPS del teléfono está apagado, el sistema pide encenderlo (`MonitorCampo`, montado en las pestañas). La posición se sigue solo con la app en primer plano (no hay seguimiento en segundo plano). Mientras algún servicio del técnico esté en ruta, en ejecución o en pausa, la app envía su posición al back (`POST …/ubicacion`) para el Seguimiento Operativo de la intranet; sin servicio en curso no se envía nada y sin conexión se omite.

**La salida se valida solo desde el día programado (HU-04).** Antes de esa fecha el técnico ve el detalle completo, pero:
- el checklist trae `salidaHabilitada: false` y `salidaMensaje` ("Aún no es el día del servicio. Podrás validar la salida el dd/mm/aaaa."),
- los ítems del checklist vienen no editables y `puedeIniciar` / `puedeSolicitarAutorizacion` en `false`,
- "Validar salida" queda deshabilitado con ese aviso, y marcar un ítem, solicitar autorización o iniciar el traslado responden `IdTipoMensaje 1` con el mismo mensaje.

La regla vive una sola vez, en `SP_ObtenerSalidaHabilitadaMovil` (usa la fecha de Lima = UTC-5); la app solo muestra lo que el back informa.
| Intranet · visto bueno de salida (HU-04) | `GET api/operaciones/autorizaciones-salida` · `PUT api/operaciones/ordenes-servicio/{idOs}/visto-bueno-salida` | `SP_ObtenerAutorizacionesSalida`, `SP_ResolverAutorizacionSalida` | `autorizacion_salida_os`, `area_servicio_rq`, `notificacion`, `auditoria_evento` (cada encargado ve y resuelve solo su área) |
| Servicios Programados (agenda) | `GET api/movil/servicios?filtro=&busqueda=` | `SP_ObtenerServiciosProgramadosMovil` | `orden_servicio`, `os_personal`, `os_equipo`, `programacion`, `programacion_equipo`, `informe_tecnico`, `alerta_predictiva`, `expediente_digital`, `expediente_bloqueador`, `requerimiento`, `orden_metrologia`, `cliente`, `sede_cliente`, `usuario` |
| Menú · cargo del encabezado | `GET api/maestros/catalogos/CARGO_USUARIO` | `SP_ObtenerCatalogo` | `tabla_maestra` |
| Perfil · Mis datos | `GET api/autenticacion/me` | `SP_ObtenerUsuarioPorId` | `usuario` |
| Perfil · Área / Cargo | `GET api/maestros/catalogos/{AREA_USUARIO \| CARGO_USUARIO}` | `SP_ObtenerCatalogo` | `tabla_maestra` |

> Cada HU nueva agrega sus filas a esta tabla.

### Tablas ya creadas en la BD para la app de campo

Están en `01_crear_tablas.sql` del back. Las de **Agenda / OS** ya se leen desde la HU-02 y la HU-03; el resto se irá habilitando con cada HU:

| Bloque | Tablas |
|---|---|
| Agenda / OS | `orden_servicio`, `os_personal`, `os_equipo`, `backlog_programacion` |
| Ejecución | `evento_campo`, `demora_registro`, `incidencia_operativa`, `jornada_laboral` |
| Evidencias y cierre | `evidencia_fotografica`, `conformidad_digital`, `informe_tecnico`, `repuesto_instalado`, `item_presalida` |
| Metrología | `orden_metrologia`, `om_equipo`, `medicion_metrologica`, `variable_ambiental`, `patron_medicion` |
| SSOMA / gastos | `ssoma_documento`, `gasto_viatico` |

Catálogos útiles en `tabla_maestra`: `TIPO_EVENTO_CAMPO`, `TIPO_EVIDENCIA`, `MOTIVO_DEMORA_RUTA`, `TIPO_INCIDENCIA_OPERATIVA`, `NIVEL_ALERTA`, `MOTIVO_BLOQUEO_SSOMA`, `TIPO_PRUEBA_METROLOGICA`, `RESULTADO_CALIBRACION`, `CONCEPTO_GASTO`, `TIPO_SERVICIO`. Se leen con `obtenerCatalogo(token, 'NOMBRE')`.

## Receta: mostrar datos nuevos de la BD en la app

1. **BD + back** (repo del back): crea la migración y el SP en `database/`, y luego el caso de uso y el endpoint. El endpoint de la app solo necesita `[Authorize]`; el token de la app ya funciona con los `[Authorize]` existentes.
2. **API de la app**: crea o edita `src/api/<modulo>.ts` con la interfaz del DTO (en camelCase) y la función que llama a `solicitar()`:
   ```ts
   export async function obtenerMiAgenda(token: string): Promise<ServicioAgenda[]> {
     if (entorno.usarMock) return mockAgenda.obtener();
     const r = await solicitar<ServicioAgenda[]>('/api/movil/agenda', { token });
     return r.datos ?? [];
   }
   ```
3. **Modo demo**: agrega la misma función en `src/api/mock.ts`, con datos de ejemplo parecidos a los de la BD.
4. **Pantalla**: carga los datos con `useConsulta`:
   ```tsx
   const { datos, cargando, error, recargar } = useConsulta((token) => obtenerMiAgenda(token));
   ```
5. **Documenta** la fila nueva en la tabla "Qué datos usa cada pantalla".

**Reglas del back que la app respeta:**
- Respuesta `{ idTipoMensaje, mensaje, datos }`: `2` es éxito, `1` es una regla de negocio (se muestra el `mensaje`) y `3` es un error.
- Las fechas llegan en hora de Lima sin zona: conviértelas con `fechaDesdeApi()`.
- Los códigos de catálogo (`tecnico_campo`, `servicio_tecnico`…) se traducen con `nombreDeCodigo(catalogo, codigo)`.

## Ver tus datos reales mientras desarrollas

**Opción 1: back en tu PC contra `total_weight_stg`** (ves los cambios del back al instante)
1. En el back, `appsettings.Development.json` ya apunta a la BD. Levántalo escuchando en la red:
   ```powershell
   dotnet run --project src/TW.Intranet.API --urls http://0.0.0.0:5277
   ```
2. En la app, en el `.env`:
   ```
   EXPO_PUBLIC_API_URL=http://<IP-de-tu-PC>:5277
   EXPO_PUBLIC_USE_MOCK=false
   ```
3. `npx expo start --clear` y abre **TW Campo (Dev)**.

**Opción 2: back de staging en Railway** (la misma BD, sin levantar nada en tu PC)
```
EXPO_PUBLIC_API_URL=https://backendintranettw-staging.up.railway.app
EXPO_PUBLIC_USE_MOCK=false
```

**Requisitos para entrar con un usuario real:**
- El back debe tener copiados los archivos del paquete del back (desplegado en el servidor si usas la opción 2).
- En la BD se debe haber ejecutado `1_BD_app_movil_HU01_a_HU03.sql`: la migración `75_acceso_app_movil.sql` y los SPs de la HU-01 a la HU-03.
- El técnico debe tener usuario de app asignado (`3_asignar_usuario_app.sql` o `PUT api/maestros/usuarios/{id}/acceso-movil`). `2_ver_cuentas_para_la_app.sql` lista las cuentas de campo con un usuario sugerido.
- Si aun así no entra, `5_diagnostico_acceso_app.sql` dice el motivo (sin usuario de app, inactivo, sesión abierta en otro equipo, bloqueo por intentos…).

**No se crean datos de prueba**: la BD es la misma de la intranet. `4_verificar_datos_reales.sql` (solo lectura) muestra, HU por HU, qué datos reales existen y qué falta coordinar.

### De dónde sale lo que muestra la agenda (y qué registra la intranet)

| Lo que muestra la app | Sale de | Situación hoy |
|---|---|---|
| Servicios del técnico (menú, Ruta del Día, Próximo Hit, agenda) | `orden_servicio` + `os_personal` | La OS se emite en el módulo OS/OM y se **programa en Programación Operativa** (HU-36, `SP_CrearProgramacion`): queda `programada` con técnico, fecha, hora y personal. Si se **reprograma** (HU-38) cambia la fecha/hora y vuelve a PENDIENTE; si se **cancela**, la OS vuelve a `emitida` sin técnico y **desaparece de la agenda**. |
| Usuario de la app | `usuario.nombre_usuario` | Ya se asigna desde la ficha de usuario de la intranet (HU-83). |
| Etiqueta LISTO / PENDIENTE / BLOQUEADO | `orden_servicio.fecha_ejecucion` (+ bloqueos) | **LISTO** = llegó el día programado (hoy o antes); **PENDIENTE** = programado para una fecha posterior; **BLOQUEADO** tiene prioridad (OS bloqueada, bloqueo del expediente o SSOMA bloqueado). "Hoy" es la fecha de Lima. Cliente confirmado y SSOMA se muestran como etiquetas aparte (`confirmacion_cliente` lo marca la intranet en HU-37; `estado_ssoma` lo deja la programación) y no cambian LISTO/PENDIENTE. |
| Objetivos | `os_equipo` + `programacion_equipo` + `informe_tecnico` | Son los equipos de la OS que se **confirmaron en la programación vigente** (lo que se elige en la ficha de Programar/Reprogramar). Si la programación no eligió equipos (o la OS es anterior a la programación operativa), cuenta todos los de la OS. Informes: HU siguientes de la app. |
| Horario, tipo de servicio, equipo de trabajo | `orden_servicio.hora_inicio/hora_fin_estimada`, `tabla_maestra`, `os_personal` | La OS refleja la programación (hora inicio y fin). La tarjeta muestra `26/10/2026 · 08:30 – 12:30`, el tipo de servicio y cuántos técnicos van. |
| Alerta predictiva / N° OM | `alerta_predictiva` / `orden_metrologia.id_os` | Sin proceso que las genere o vincule todavía. La tarjeta muestra el texto de la alerta de mayor prioridad (`alertaPredictiva`, máx. 120 caracteres) o, si no hay, la cantidad. |

### Detalle del servicio = modal "Detalle de la Programación" de la intranet

Al pulsar **Ver detalle**, la app muestra lo que el coordinador ve en Programación Operativa → Detalle de la Programación (HU-37), pensado para el técnico:

| Modal de la intranet | En la app (Servicio Programado) | Notas |
|---|---|---|
| Cliente, fecha, horario, técnico ppal., sede, ubicación, tipo de servicio, duración | Tarjeta de destino (fecha/hora con duración, dirección, lugar, tipo) | `horaFin` y `duracionHoras` salen de la OS. |
| Código y observaciones de la programación | Sección **Programación** (`PRG-…`, estado, observaciones) | `programacion` viene vacío en OS anteriores a la programación operativa. |
| Técnicos asignados (+ SSOMA) | Sección **Equipo de trabajo**: nombre, cargo, principal/apoyo, "(tú)" y etiqueta SSOMA de hoy | El **motivo** SSOMA solo se ve en el propio técnico; de los compañeros solo el estado. |
| Equipos | Sección **Equipos** (marca, modelo, N° de serie, código TW) | Los confirmados en la programación (mismos que cuenta *Objetivos*). |
| Conceptos | Sección **Conceptos del servicio** | `os_concepto`. |
| Respuestas del cliente | Sección **Respuestas del cliente** (resultado, canal, quién, cuándo, comentario) | Las registra la intranet (HU-37). |
| Timeline | **Historial reciente** (programación creada, respuesta del cliente, reprogramación, cancelación, con anterior → actual) | Mismos títulos que la intranet. |
| Alertas SSOMA sobrevenidas | Etiqueta SSOMA del técnico y su motivo en *Equipo de trabajo* | Misma regla que la intranet (`SP_EvaluarSsomaProgramacion`). |
| Checklist de validación, Viáticos, "Creada por", "Próximo paso" y los botones Reprogramar / Cancelar / Registrar respuesta | **No se muestran** | Son de gestión del coordinador (la app ya tiene su propio checklist de salida) o datos de otros técnicos (viáticos). |

**Servicio BLOQUEADO (HU-03):** la tarjeta muestra el motivo y el botón *Detalle bloqueado*. Además, el back no entrega el detalle (`SP_ObtenerDetalleServicioMovil` responde `IdTipoMensaje 1` con el motivo) hasta que se levante. La regla vive en `SP_ObtenerBloqueoServicioMovil`.

**Filtros de la agenda (HU-03):** la app pide la lista completa (`filtro=todos`) y calcula Todos / Hoy / Pendientes y sus contadores en `src/utilidades/agenda.ts`, con la fecha de Lima. El back sigue aceptando `filtro` y `busqueda`.

Cualquier cambio en la BD (una OS nueva para el técnico, su área o nombre) se ve en la app al **deslizar hacia abajo**. No hay botón de actualizar.


## HU-14 / HU-34 — Correlativos de Metrología

Todo bajo `api/movil/correlativos` (`src/api/correlativos.ts`, con modo demo). El back decide las reglas; la app solo muestra.

**Técnico (HU-14)** — etapa 5 "Correlativo y certificado" del trabajo en el equipo (`SP_ObtenerTrabajoEquipoMovil`: conforme con el certificado guardado, en curso con un ticket abierto, bloqueada hasta finalizar los ensayos):
- `GET …/servicios/{idOs}/equipos/{idOsEquipo}/solicitud` (`SP_ObtenerSolicitudCorrelativoMovil`): datos del equipo, OS u OM según la RQ, tipos de certificado (catálogo `TIPO_CERTIFICADO_MET`: metrológico, calibración, temperatura, masa, volumen y Otro; con "Otro" el `POST` del ticket, normal o anticipado, lleva además `tipoOtro`, hasta 100 caracteres, que se guarda en `ticket_metrologia.tipo_certificado_otro` y es el nombre que se muestra), si se puede solicitar y por qué no, el correlativo asignado sin usar y la reserva libre.
- `POST …/tickets` (`SP_SolicitarCorrelativoMovil`): crea el ticket `TK-MET-#####` (`ticket_metrologia`). Exige Hard Stop, equipo en ejecución, ensayos finalizados, sin certificado y un solo ticket abierto por equipo; avisa a los jefes de Metrología y al técnico.
- `GET tickets?filtro=todos|pendientes|asignados&idOs=` (`SP_ObtenerTicketsCorrelativoMovil`): "Mis tickets", con recarga cada ~30 s.
- `PUT …/certificado` (`SP_GuardarCertificadoMovil`): el correlativo asignado (o uno de la reserva del técnico) pasa a ser `informe_tecnico.numero_certificado` y queda usado.
- `POST reserva` (`SP_GenerarReservaCorrelativosMovil`): YA NO genera nada (responde `generados = 0`); se conserva por compatibilidad con la app instalada. Sin señal el técnico se apoya en el correlativo ANTICIPADO que asigna Jefatura (ver abajo).

**Jefe de Metrología (HU-34)** — tarjeta Correlativos del menú de Jefatura (solo Metrología; los demás ven el candado):
- `GET jefatura` (`SP_ObtenerCorrelativosJefaturaMovil`): KPIs Pendientes / Asignados hoy / Reservados, tickets pendientes y asignados hoy (con patrón y resultado de los ensayos), el siguiente correlativo sugerido y la reserva por técnico.
- `POST jefatura/tickets/{idTicket}/asignar` body `{ correlativo, idResponsable }` (`SP_AsignarCorrelativoMovil`): ambos OBLIGATORIOS. El responsable se elige primero, escribiendo su nombre letra por letra (la app solo señala como sugerencia al técnico que envía la solicitud; es un usuario activo de Metrología, el solicitante o quien asigna; sale en los PDF y avisa también al responsable si es otra persona). El correlativo lo escribe a mano el jefe, sin sugerencia ni generación automática (formato LIBRE de hasta 20 caracteres, porque la empresa lo genera en otro sistema; CC-0000-AAAA es solo el ejemplo que muestra la app. Si trae ese formato debe ser del año actual y sigue la secuencia propia; si no, se guarda tal cual con año 0 sin tocar la secuencia). No puede estar ya emitido; avisa al técnico ("Correlativo asignado · Ver ticket").
- `POST jefatura/reserva`: ya no genera la reserva diaria (la app dejó de llamarlo). Los correlativos que ya estaban reservados no se borran.
- **Sin señal (contingencia):** el técnico pide el correlativo anticipado en ruta (con señal), Jefatura lo asigna con su responsable y la app lo descarga con la orden. En planta sin señal, «Correlativo y certificado» → Guardar deja el certificado en el teléfono (`api/colaTrabajo.ts`, tipo `certificado`, se envía después de los ensayos) y se manda solo al volver la conexión: `PUT …/equipos/{idOsEquipo}/certificado`. Si el servidor lo rechaza (ya usado, ensayos sin finalizar) se avisa al técnico.

**Offline:** las pantallas muestran lo último guardado sin conexión; solicitar, asignar, guardar el certificado y generar la reserva exigen conexión. **Pendiente:** usar un correlativo de la reserva SIN conexión desde el teléfono (necesita cola local y conciliación) y la confirmación de Metrología de los correlativos "usados · por confirmar".

**Notificaciones nuevas** (`SP_ObtenerNotificacionesMovil`): `correlativo_solicitado` y `correlativo_asignado` (técnico → Mis tickets) y `correlativo_solicitud` (jefe → Correlativos).

## HU-15 / HU-16 — Cabecera del informe y Hard Stop de cierre

Script: `backend_intranet_tw/database/procedures/_aplicar_informe_equipo_movil.sql` (migración `104_informe_equipo_movil.sql` + procedimientos; se aplica DESPUÉS de los de HU-28, HU-29/30 y HU-14/34 y ANTES del de la HU-17). Todo bajo `api/movil/servicios/{idOs}/equipos/{idOsEquipo}` (`src/api/informe.ts`, con modo demo). El back decide; la app solo muestra.

- **Historial de informes por equipo** — botón «Historial de informes» en cada equipo de los objetivos de la orden y en «Trabajo en el equipo». `GET api/movil/servicios/{idOs}/equipos/{idOsEquipo}/historial` (`SP_ObtenerHistorialEquipoMovil`; `informe_tecnico`, `informe_observacion`, `informe_recomendacion`, `informe_ensayo`): informes anteriores del mismo equipo, de esta y otras órdenes, sin borradores ni complementarios, solo la última versión, máx. 50 y sin precios. Acceso: el equipo debe estar en una OS del técnico. Sin conexión se ve lo último consultado. Requiere `database/_aplicar_historial_equipo.sql`.
- **Cabecera (HU-15)** — `GET …/cabecera-informe` (`SP_ObtenerCabeceraInformeMovil`: Datos con RQ, OS/OM por `SP_TipoOrdenMovil`, cliente, equipo y datos del informe; checklist del catálogo `CHECKLIST_SERVICIO` según OS u OM; recomendaciones, fallas con fotos y pruebas, pruebas generales de HU-10 y listas) y `PUT …/cabecera-informe` (`SP_GuardarCabeceraInformeMovil`). El PUT lleva solo las secciones que cambian (una ausente no se toca) y devuelve la cabecera actualizada. **Cada falla exige una prueba que la justifique** (repetibilidad, pesaje o excentricidad): la app envía L e I y el servidor calcula E = I − L y el EMP con la misma regla de Ensayos (`SP_EspecEquipoMovil` + `SP_EmpEnsayoMovil`). Una falla es una `informe_observacion` (OBS-01…, severidad → `nivel_afectacion`), su prueba `informe_observacion_prueba`, sus fotos `evidencia_fotografica` con `codigo = 'falla'` e `id_observacion`; el checklist son filas de `informe_procedimiento`; las recomendaciones, `informe_recomendacion`. "Quién atiende en planta" sale del contacto de la OS y se guarda en `informe_tecnico.responsable_*` (lo usa la Firma de informes).
- **Pre-informe (PDF de la cabecera)** — `GET …/cabecera-informe/pdf` (QuestPDF, `GeneradorPreInformePdf`; lee lo ya guardado con `SP_ObtenerCabeceraInformeMovil`, no escribe nada ni asigna N° de informe). Solo con la cabecera completa: quién atiende en planta, Detalle Serv. guardado, recomendaciones (o «sin»), fallas con su prueba (o «sin»), pruebas generales finalizadas y diagnóstico (`ReglasPreInformeMovil`; la app avisa qué falta con `pendientesPreInforme`, misma regla); si falta algo responde 400 con la lista. El PDF lleva la marca «DOCUMENTO NO OFICIAL» y al final un espacio para la firma del encargado de planta (nombre y cargo precargados, DNI y fecha en blanco). En la pantalla es el botón flotante encima de Guardar: pide confirmación, descarga a la carpeta `pre-informes` y lo abre con el lector de PDF del teléfono (desde ahí se imprime). Exige conexión y que no haya cambios sin guardar.
- **Diagnóstico final con IA (automático)** — la IA decide severidad, estado del equipo, revisión de Jefatura, precotización, segunda visita y redacta el análisis de conformidad (`GeminiRedactorDiagnostico` con respaldo Groq → `SP_GuardarDiagnosticoIaMovil`). Se dispara sola: la app llama a `POST …/cabecera-informe/diagnostico-ia` en cuanto están ensayos finalizados, Detalle Serv., recomendaciones y fallas (y otra vez si los datos cambian), y `GET …/cierre` la elabora antes de validar si falta. **No envía cliente, contactos ni técnico**. Guardas del servidor (`DiagnosticoMovil.Ajustar`): la severidad no baja de la peor falla y con lecturas fuera de EMP el equipo no queda «operativo»; el resultado (conforme · con observaciones · no conforme) lo calcula el servidor. «Aplica garantía» sigue siendo del técnico (no hay datos de garantía). Los campos son de solo lectura; solo sin señal, o si la IA no responde (`disponible = false`), el técnico los registra y escribe el texto (`diagnosticoManual`, 20 a 3000 caracteres), que no se reemplaza solo. Se guarda en `informe_tecnico.diagnostico_principal` (Revisión de Informes y PDF) con `diagnostico_origen`, `diagnostico_conformidad` y `diagnostico_huella`. La app no deja generar el informe sin diagnóstico al día (el registro de informes de la intranet no lo exige). Requiere `database/_aplicar_diagnostico_ia.sql`.
- **Fotos de las fallas** — `POST …/cabecera-informe/fotos` (multipart `archivo` JPEG de la cámara, ≤ 6 MB; `SP_RegistrarFotoFallaMovil`) devuelve `idEvidencia`, que se envía en `fotos` de la falla al guardar; se ve con `GET …/evidencias/{id}/archivo`. No pasa por la IA ni cuenta en las 9 evidencias de HU-11.
- **Hard Stop (HU-16)** — `GET …/cierre` (`SP_ValidarCierreEquipoMovil`) valida las 5 etapas con la MISMA regla que pinta Trabajo en el equipo (`SP_ArmarEtapasEquipoMovil`, también usada por `SP_ObtenerTrabajoEquipoMovil`): devuelve las etapas con su estado (`conforme · en_curso · pendiente · bloqueado · no_conforme`) y los pendientes con su texto ("Falta la foto Final", "Error crítico en 20,000 kg (+34 kg · EMP ±20 kg)", "Falta completar el Diagnóstico final", "Esperando el correlativo de Metrología (TK-…)"). Un ensayo finalizado CON error crítico es **no_conforme** y bloquea. `POST …/informe` (`SP_GenerarInformeEquipoMovil`, idempotente) con las 5 conformes asigna el N° `NNNN-AAAA` (`informe_secuencia`; se copia a `informe_tecnico.numero`, antes `BRR-…`), marca `generado_en` y deja el equipo COMPLETADO (`os_equipo.estado_ejecucion = 'ejecutado'`); la app sigue a `/firma-informes?id={idOs}`. El informe NO cambia de estado: el envío a Revisión Técnica de la intranet queda para el cierre del servicio (HU-17).
- **Offline:** las pantallas muestran lo último guardado (`conRespaldo`); guardar, subir fotos de fallas, validar el cierre y generar el informe exigen conexión. **Pendiente:** guardar el borrador de la cabecera en el teléfono para completarlo sin señal.

## HU-17 — Firma de informes y constancia de servicio

Script: `backend_intranet_tw/database/procedures/_aplicar_firma_constancia_movil.sql` (migración `105_firma_constancia_movil.sql` + 10 procedimientos; se aplica DESPUÉS del de la HU-15 / HU-16, que crea `informe_tecnico.numero_informe`, `generado_en` y `responsable_*`, y del de los correlativos). Tablas: `os_firma_responsable` (una fila por responsable y OS) y `os_constancia` (una por OS). Parámetros en `tabla_maestra` (`PARAMETRO_PROGRAMACION`, columna `Num2`): `FIRMA_ACEPTACION_TACITA_HORAS` (48), `FIRMA_SIMILITUD_MAXIMA_PCT` (90) y `CONSTANCIA_ENVIO_CORREO` (0 = no envía correos).

- `GET api/movil/servicios/{idOs}/firma-informes` → `SP_ObtenerFirmasMovil`: un informe por equipo (COMPLETO = generado y con "Quién atiende en planta"; INCOMPLETO con su motivo), los responsables (nombre + cargo; una firma vale para todos sus informes), el plazo de aceptación tácita (`segundosRestantes`, desde la generación del primer informe; la app descuenta) y las firmas con sus trazos. `GET …/firma-informes/resumen` → `SP_ResumenFirmasOsMovil` (acceso en los objetivos).
- `POST …/firma-informes/{clave}/firma` (JSON: `modo` = dispositivo con `trazos` | ausente con `motivo`) y `POST …/firma-informes/{clave}/fisico` (multipart: `foto` JPEG de la cámara y `nombre`) → `SP_GuardarFirmaResponsableMovil`; devuelven la lista actualizada. La firma por dispositivo viaja como `{"trazos":[[[x,y],…],…]}` (puntos entre 0 y 1 del lienzo, que siempre tiene proporción 2,5 : 1; máx. 40 trazos y 2000 puntos). El caso de uso valida la forma, calcula el hash SHA-256 y rechaza la firma si el servicio `ComparadorFirmas` la encuentra igual (≥ 90 %) a la de OTRO responsable de la misma orden ("La firma no corresponde a este responsable: coincide en un N % con la firma de X…"). "Editar firma" reemplaza la firma (versión + 1) y la anterior queda en `auditoria_evento`. "Cliente ausente" deja constancia de la aceptación tácita (quién, cuándo, motivo); la firma sigue pendiente y, vencido el plazo, el responsable cuenta como resuelto.
- **Sin señal (contingencia):** firmar en el teléfono, «cliente ausente» y el formato físico (foto) de responsables y de la constancia se guardan en el teléfono con la hora real (`src/api/colaFirmas.ts`, un archivo por técnico; la foto se copia a la carpeta de documentos) y se envían solos al volver la señal, en este orden: firmas de responsables → formato físico de responsables → firma de la constancia → formato físico de la constancia (después del trabajo, las evidencias y antes de los gastos). Los mismos endpoints de abajo; si el servidor rechaza (p. ej. firmas iguales entre responsables) se descarta y se avisa al técnico. **Generar la constancia (cerrar el servicio) sigue exigiendo conexión.** Las pantallas muestran «guardada en el teléfono · por enviar».
- **Salir de planta con la firma pendiente:** el Reloj marcador deja marcar la salida aunque el cliente no haya firmado (también sin señal: la marcación se envía al volver la conexión). `SP_RegistrarMarcacionJornadaMovil` llama a `SP_AvisarFirmaPendienteSalidaMovil`: si la conformidad del cliente (o firmas de responsables) sigue pendiente avisa a Jefatura («Firma del cliente pendiente · OS-…», módulo `control_campo`, tipo `firma_pendiente`, prioridad alta, con la hora real de la salida y «(sin señal)»), sin duplicar mientras la anterior siga sin leer. Si el cliente ya firmó no se avisa, y si firma después (teléfono, formato físico o link / QR: `SP_GuardarConstanciaMovil`, `SP_FirmarEnlaceCliente`) el aviso queda leído. Sin señal la app envía la salida de planta DESPUÉS de las firmas guardadas en el teléfono (`sincronizarJornada(…, 'salida')` en `api/sincronizador.ts`), para que el servidor vea la firma que el cliente ya dio en planta. Script: `backend_intranet_tw/database/_aplicar_salida_firma_pendiente.sql`.
- `GET …/constancia` → `SP_ObtenerConstanciaMovil`; `POST …/constancia/firma` (JSON `trazos` + `nombre`), `…/constancia/fisico` (multipart, opcional) y `…/constancia/generar` → `SP_GuardarConstanciaMovil` (devuelven la constancia). `GET …/constancia/archivo[?tipo=foto]` sirve el PDF o la foto del formato físico.
- **Cierre del servicio:** cuando todos los informes están completos y con sus responsables resueltos, y la constancia está firmada y generada, el caso de uso `CierreServicioMovilCasoDeUso` arma el PDF (QuestPDF, firmas como vectores), lo guarda y, solo con `CONSTANCIA_ENVIO_CORREO` = 1 y el correo configurado, lo envía al contacto del cliente; `SP_RegistrarCierreConstanciaMovil` persiste `cerrada_en` y el resultado del envío (en_espera · enviado · error · desactivado · sin_correo). **No cambia `orden_servicio.estado`**: no hay una regla de cierre iniciada por el técnico (la finalización la registra Seguimiento Operativo).
- **Offline:** las pantallas muestran lo último guardado; firmar, subir el formato físico y generar la constancia exigen conexión. **Pendiente:** guardar la constancia en el teléfono y enviarla al volver la señal, validar con IA la legibilidad de la foto del formato físico y que el cierre cambie el estado de la OS.
- **Informes y conformidad:** los informes los firman sus responsables en la app (`/firma-informes`). La conformidad del cliente es el paso de la constancia (link, QR, teléfono o formato físico); si al firmarla queda algún informe sin firma, esa firma lo cubre (`SP_CubrirFirmasConConstancia`) para que el servicio no se quede abierto. Por dispositivo se exige que estén generados los informes de todos los equipos.
- **Link y QR del responsable:** `POST …/firma-informes/{clave}/enlace` (`SP_CrearEnlaceFirmaResponsableMovil`) abre la misma página pública con solo los informes de ese responsable; al firmar (`SP_FirmarEnlaceCliente`) queda su firma y el link deja de servir. Se rechaza una firma igual a la de otro responsable. Script: `_aplicar_firma_responsable_por_enlace.sql` (migración 145).
- **Constancia con link enviado:** `GET …/constancia` trae `enlaceEnviado` (link o QR de conformidad vigente). Con él la app oculta "Firma cliente" (también cuando el cliente ya firmó) y deja generar la constancia sin la firma; el servicio sigue "Pendiente por la conformidad del cliente" y se cierra al firmar. El formato físico sigue disponible. En la agenda, tocar ese aviso abre la constancia. Script: `_aplicar_constancia_con_enlace.sql`.
- **Firma por link y QR:** `POST api/movil/servicios/{idOs}/constancia/enlace` (`SP_CrearEnlaceFirmaMovil`) devuelve la URL, su QR (PNG en base64) y el vencimiento (30 días). La página pública la sirve el backend en `/firma/{token}` (sin sesión, límite por IP): muestra los informes en PDF y recibe la firma (`SP_FirmarEnlaceCliente`), que cierra el servicio y avisa a los técnicos. El enlace deja de dar acceso al firmar por cualquier medio, al vencer o si la OS se anula (`SP_ValidarEnlaceFirma`). `FirmaCliente__UrlBase` fija el dominio público (si no, el de la API). Script: `_aplicar_firma_por_enlace.sql` (migración 144).
- **Agenda:** `pendienteConformidad` = todos los informes generados y servicio sin cerrar; esos servicios siguen listados (informes de los últimos 30 días) aunque haya pasado su fecha.

## HU-33 — Revisión de informes técnicos (Jefe de Área)

Tarjeta **Informes y Certificados** del menú de Jefatura → `/informes-revision` (lista) → `/informe-revision?id=` (detalle). Todo exige conexión. Es la versión móvil de la Revisión Técnica de la intranet (HU-56 a HU-59): usa la misma base de informes (`SP_ArmarBaseInformes`) y el mismo cierre (`SP_RegistrarRevisionInforme`).

| Pantalla | Endpoint | SP | Tablas |
|---|---|---|---|
| Informes por revisar (KPIs: pendientes, observados, sin evidencias, SLA vencido · pestañas Por revisar / En corrección / Aprobados · búsqueda) | `GET api/movil/jefatura/informes?grupo=&busqueda=` | `SP_ObtenerInformesRevisionMovil` | `informe_tecnico`, `informe_correccion`, `evidencia_fotografica`, `orden_servicio`, `usuario` |
| Revisar informe (resumen, diagnóstico, validaciones, evidencias con las forzadas resaltadas, corrección pedida) | `GET api/movil/jefatura/informes/{id}` | `SP_ObtenerInformeRevisionMovil` | las anteriores + `informe_ensayo`, `informe_procedimiento`, `os_firma_responsable` |
| Foto o video de una evidencia | `GET api/movil/jefatura/informes/{id}/evidencias/{idEvidencia}/archivo[?cuadro=true]` | `SP_ObtenerArchivoEvidenciaInformeMovil` | `evidencia_fotografica` |
| Observar (motivo, secciones, qué corregir, plazo) | `PUT api/movil/jefatura/informes/{id}/observar` | `SP_ObservarInformeMovil` | `informe_correccion`, `informe_tecnico` (estado `observado`), `notificacion`, `auditoria_evento` |
| Aprobar y liberar (solo con las validaciones obligatorias completas) | `PUT api/movil/jefatura/informes/{id}/aprobar` | `SP_AprobarInformeMovil` → `SP_RegistrarRevisionInforme` | `informe_tecnico` (estado `revisado`), `notificacion`, `auditoria_evento` |

- **Quién ve qué (regla Área + Rol):** las áreas Gerencia, Operaciones, Administración, TI, SSOMA, Calidad y Comercial (cualquier rol) y los Administradores ven los informes de todas las áreas; el Supervisor de Servicio Técnico / Metrología, solo los de su área; Usuario / Visor de ST o Metrología no tienen Jefatura. Además hacen falta los permisos de la intranet `rt_bandeja` (ver) y `rt_revisar` (aprobar u observar).
- **Observar:** el informe pasa a `observado` (pestaña "En corrección") y el técnico recibe una notificación (y el push al celular) con el motivo, las secciones, qué corregir y el plazo. Solo una corrección pendiente por informe.
- **Pendiente (HU del técnico):** que el técnico vea la solicitud dentro de su app, corrija y reenvíe el informe (hoy recibe el aviso en Notificaciones).

## HU-35 — Viáticos y gastos del equipo (Jefe de Área)

Tarjeta **Viáticos y Gastos** del menú de Jefatura → `/viaticos-equipo`. Todo exige conexión. Reutiliza la gestión de viáticos de la intranet (HU-45): asignar = `SP_GuardarViaticosProgramacion`; revisar un gasto = `SP_RevisarGastoMovil` (→ `SP_RevisarGastoProgramacion`).

| Pantalla | Endpoint | SP | Tablas |
|---|---|---|---|
| Resumen por servicio (asignado · rendido · por revisar) | `GET api/movil/jefatura/viaticos` | `SP_ObtenerViaticosEquipoMovil` (alcance en `SP_ArmarAlcanceViaticosMovil`) | `gasto_viatico`, `programacion`, `orden_servicio`, `programacion_rendicion` |
| Detalle de un servicio (viáticos por técnico y concepto, gastos rendidos con la lectura de la IA) | `GET api/movil/jefatura/viaticos/{idOs}` | `SP_ObtenerViaticoServicioEquipoMovil` | las anteriores + `gasto_viatico_foto` |
| Asignar viático (movilidad, alimentación, alojamiento, otros · pendiente o ya depositado) | `PUT api/movil/jefatura/viaticos/{idOs}/asignacion` | `SP_AsignarViaticoEquipoMovil` → `SP_GuardarViaticosProgramacion` | `gasto_viatico`, `notificacion`, `auditoria_evento` |
| Revisar gasto con comprobante (aprobar · observar con comentario · rechazar con motivo) | `PUT api/movil/aprobaciones/gastos/{id}` (HU-31) | `SP_RevisarGastoMovil` | `gasto_viatico` |

- **Quién ve qué (regla Área + Rol):** las áreas que ven todo y los Administradores, los servicios de todas las áreas; el Supervisor de Servicio Técnico / Metrología, los de su área (según la RQ). Asignar y revisar exige además el permiso de la intranet `prog_aprobar_reprogramacion`.
- **Depósito:** el jefe puede marcar «Ya depositado» al asignar (excepción pedida por el dueño a la regla «este módulo nunca marca depositado»; Contabilidad también puede marcarlo en la intranet). Un depósito no se revierte. El técnico recibe «Viático asignado» y lo ve al instante en Viáticos y Gastos (HU-25).
- **Concurrencia:** si Contabilidad o otro jefe cambió la asignación mientras se editaba, se rechaza y hay que recargar.

## HU-36 — Mi equipo: asistencia y ubicación (Jefe de Área)

Tarjeta **Mi Equipo** del menú de Jefatura → `/equipo` → `/equipo-tecnico?id=` (ficha) → `/equipo-horas?id=` (horas contabilizadas). Todo exige conexión.

| Pantalla | Endpoint | SP | Tablas |
|---|---|---|---|
| Mi equipo (En labores · Refrigerio · Tardanza · Sin marcar, servicio actual y ubicación) | `GET api/movil/jefatura/equipo` | `SP_ObtenerEquipoJefaturaMovil` (equipo en `SP_ArmarEquipoJefaturaMovil`, estado en `SP_EstadoJornadaMovil`) | `jornada_marcacion`, `jornada_salida`, `orden_servicio`, `ubicacion_tecnico`, `usuario` |
| Ficha del técnico (marcaciones del día, SSOMA, carga de la semana, llamar) | `GET api/movil/jefatura/equipo/tecnicos/{id}` | `SP_ObtenerFichaEquipoTecnicoMovil` | las anteriores + `programacion`, `evento_campo` |
| Horas contabilizadas (calendario del mes, acumulado semanal y mensual, historial) | `GET api/movil/jefatura/equipo/tecnicos/{id}/horas?mes=yyyy-MM` | `SP_ObtenerHorasTecnicoMovil` → `SP_ConsolidarHorasTecnicoMovil` | `evento_campo`, `tecnico_horas_dia`, `tecnico_horas_servicio`, `tecnico_horas_mes` |

- **Estado** (excluyentes): finalizó > refrigerio > sin marcar > tardanza > en labores, según el Reloj Marcador (HU-20).
- **Quién ve qué (regla Área + Rol):** las áreas que ven todo y los Administradores, todos los técnicos; el Supervisor de Servicio Técnico / Metrología, los de su área.
- **Horas contabilizadas:** tiempo real en servicio (desde `INICIO_TRABAJO` hasta `CIERRE` de cada OS u OM; unión sin doble conteo). Servicio de hoy sin fin: se cuenta hasta ahora; de un día anterior sin fin: 0 y el día queda «sin cierre». Un mes pasado queda cerrado como foto (historial); el historial de meses anteriores se completa la primera vez que se abren las horas del técnico.
- **Carga de la semana:** horas programadas por día (lunes a viernes) frente a 5 × `HORAS_JORNADA`; baja < 50 %, normal 50–84 %, alta ≥ 85 %.

## HU-37 — Agenda y carga del área (Jefe de Área)

Tarjeta **Agenda del Área** del menú de Jefatura → `/agenda-area` (vistas Semana · Día · Carga y el modal «Conflicto de programación»). Todo exige conexión. La programación completa sigue en la intranet (Módulo 8); en la app el jefe consulta y hace ajustes rápidos. Envuelve las reglas de la Programación (HU-35 a HU-39); no duplica ninguna.

| Pantalla | Endpoint | SP | Tablas |
|---|---|---|---|
| Agenda semanal por técnico (estado por color, carga por día, conflictos) | `GET api/movil/jefatura/agenda?desde=yyyy-MM-dd` | `SP_ObtenerAgendaAreaMovil` (base en `SP_ArmarBaseProgramacion` y `SP_ArmarConflictosProgramacion`; alcance en `SP_ArmarEquipoAgendaMovil`) | `programacion`, `orden_servicio`, `os_personal`, `usuario` |
| Detalle del conflicto (servicios cruzados, técnico sugerido, motivos) | `GET api/movil/jefatura/agenda/conflictos/detalle?tipo=&idTecnico=&idOsA=&idOsB=` | `SP_ObtenerConflictoAgendaMovil` → `SP_ObtenerConflictoProgramacion` | las anteriores + catálogo `MOTIVO_REPROGRAMACION` |
| Resolver: cambiar técnico · cambiar horario · reprogramar con motivo | `PUT api/movil/jefatura/agenda/conflictos/resolver` | `SP_ResolverConflictoAgendaMovil` → `SP_ResolverConflictoProgramacion` → `SP_ReprogramarProgramacion` | `programacion`, `notificacion`, `auditoria_evento` |

- **Quién ve qué (regla Área + Rol):** las áreas que ven todo y los Administradores, todos los técnicos; el Supervisor de Servicio Técnico / Metrología, los de su área. Ver exige `prog_bandeja`; resolver, `prog_gestionar`.
- **Circuito (lo decide el servidor):** con `prog_aprobar_reprogramacion` el cambio se aplica al instante (`directa`); sin él queda como solicitud pendiente (`solicitud`) hasta que el Jefe de Operaciones la apruebe; sin `prog_gestionar` es solo lectura.
- **Nivel de carga por día:** libre · baja · óptima · alta · sobrecarga (regla de la intranet: sobrecarga > 10 h o servicios solapados). El banner de conflictos muestra todos los pendientes del alcance (el mismo número que el menú).
- «Cambiar horario» = reprogramar el mismo día con otras horas.

## HU-23 — Recepción de instrumentos (OM) en el taller (Técnico de Metrología)

Módulo **Recepción Instrumentos OM** del menú (hoy sin ruta) → `/recepcion-om` (Por recibir · Recibidos hoy), `/recepcion-om/detalle?om=` (instrumentos y trazabilidad de entrega), `/recepcion-om/instrumento?om&eq` (estado físico, observaciones, accesorios y fotos con cámara viva), recepción parcial con motivo, firma de quien entrega y constancia en PDF. Todo exige conexión. La OM vive en `orden_servicio` con `tipo = 'OM'` y sus instrumentos son sus `os_equipo`. No exige llegada GPS (el instrumento está en el taller). El técnico sale del token y solo ve las OM que tiene asignadas (principal u `os_personal`); la regla de acceso y la de «instrumento recibido» están una sola vez en `SP_ArmarOmTecnicoMovil` y `SP_ArmarInstrumentosRecepcionOmMovil`.

| Pantalla | Endpoint | SP | Tablas |
|---|---|---|---|
| Por recibir / Recibidos hoy (búsqueda por N° de OM, cliente o guía) | `GET api/movil/recepcion-om?busqueda=` | `SP_ObtenerRecepcionesOmMovil` | `orden_servicio`, `os_equipo`, `om_recepcion`, `om_recepcion_equipo`, `cliente` |
| Resumen de la OM, instrumentos y recepciones registradas | `GET api/movil/recepcion-om/{idOs}` | `SP_ObtenerRecepcionOmMovil` | las anteriores + `equipo_cliente`, `om_recepcion_foto`, `usuario` |
| Foto de recepción de un instrumento (JPEG de la cámara ≤ 6 MB, máx. 8 pendientes, sin IA) | `POST api/movil/recepcion-om/{idOs}/instrumentos/{idOsEquipo}/fotos` (multipart `archivo`) | `SP_RegistrarFotoRecepcionOmMovil` | `om_recepcion_foto` |
| Fotos pendientes del instrumento (reanudar) · quitar una | `GET` / `DELETE api/movil/recepcion-om/{idOs}/instrumentos/{idOsEquipo}/fotos[/{idFoto}]` | `SP_ObtenerFotosRecepcionOmMovil` · `SP_QuitarFotoRecepcionOmMovil` | `om_recepcion_foto` |
| Ver una foto | `GET api/movil/recepcion-om/fotos/{idFoto}/archivo` | `SP_ObtenerArchivoFotoRecepcionOmMovil` | `om_recepcion_foto` |
| Escanear etiqueta del instrumento | `GET api/movil/recepcion-om/{idOs}/buscar-qr?texto=` | `SP_BuscarInstrumentoQrRecepcionOmMovil` (usa `SP_NormalizarQrMovil`) | `equipo_cliente`, `equipo_qr` |
| Registrar recepción (total o parcial) | `POST api/movil/recepcion-om/{idOs}` | `SP_RegistrarRecepcionOmMovil` → `SP_CatalogoAccesoriosRecepcionOmMovil`, `SP_ArmarAprobadoresOsMovil` | `om_recepcion`, `om_recepcion_equipo`, `om_recepcion_foto`, `notificacion`, `auditoria_evento` |
| Constancia de recepción (PDF) | `GET api/movil/recepcion-om/recepciones/{idRecepcion}/constancia` | `SP_ObtenerConstanciaRecepcionOmMovil` · `SP_GuardarConstanciaRecepcionOmMovil` | `om_recepcion` + las anteriores |

- **Datos obligatorios de la recepción:** N° de guía (3–40), medio (`cliente_taller` · `courier` · `traslado_tw`), quien entrega (3–120; empresa o cargo opcional ≤ 120), y por cada instrumento: estado físico (`conforme` · `observado`), observaciones (10–500, también si es conforme), accesorios y de 3 a 8 fotos. Recibió = el técnico del token; fecha y hora = las del servidor (Lima en las lecturas).
- **Accesorios (catálogo fijo):** `caja_original` Caja original · `adaptador_corriente` Adaptador de corriente · `protector_plato` Protector de plato · `manual` Manual · `otro` Otro.
- **Estado de la recepción (lo decide el SP):** `parcial` si quedan instrumentos sin recibir (motivo obligatorio de 10 a 300 caracteres) · si no, `observado` si alguno de los recibidos está observado · si no, `conforme`. Un instrumento no se recibe dos veces en la misma OM; la OM queda abierta hasta recibir lo que falta y aparece en «Por recibir» como `parcial`.
- **Recepción parcial → aviso a Programación:** notificación «Recepción parcial: OM-…» (abre el servicio) a los usuarios de Operaciones con el permiso `prog_bandeja`; si no hay ninguno, a los jefes / administradores del área de la OM (`SP_ArmarAprobadoresOsMovil`).
- **Firma de quien entrega:** `{ "trazos": [[[x,y],…],…] }` (trazos normalizados 0–1, igual que la firma de la HU-17: `ComparadorFirmas.Leer`); se guarda como JSON, sin imagen.
- **Constancia:** PDF A4 (QuestPDF) con la trazabilidad, los instrumentos, el motivo y los pendientes si es parcial y la firma vectorial. Se genera y guarda al registrar; si `CONSTANCIA_ENVIO_CORREO` = 1 y el contacto de la OM tiene correo se envía (best-effort: si falla, la recepción queda igual y `correoEnviado = false`). Si el archivo ya no está, la descarga lo vuelve a generar.
- **Pendiente / no incluido:** «Enviar link / QR» al cliente, y el aviso al técnico cuando Programación completa la recepción.
- Script: `backend_intranet_tw/database/_aplicar_recepcion_om_movil.sql` (migración 124 + 13 procedimientos).

## HU-18 — Trabajo sin conexión (base: conexión, descarga del día y envío automático)

Sin endpoints nuevos: todo es del teléfono. Se apoya en lo que ya existía (`conRespaldo` para ver datos sin señal y las colas de HU-05/06/07/11/20/27/19) y lo unifica.
- **Estado de conexión** (`src/conexion/estadoConexion.ts`, sin librerías nativas): `solicitar` marca «en línea» con cualquier respuesta del servidor y «sin conexión» con un fallo de red (un simple tiempo de espera no cuenta: puede ser un servidor lento o la IA). Mientras no hay señal, `VigilanteConexion` sondea `GET api/autenticacion/me` cada ~10 s y al volver la app a primer plano; la primera respuesta devuelve «en línea». `useConexion()` → `{ enLinea, sinConexionDesde }`. No se muestra en la demo (`EXPO_PUBLIC_USE_MOCK`) ni en web.
- **Aviso «Sin conexión · lo que registres se guarda en el teléfono»** (`BannerSinConexion`): va dentro de `EncabezadoApp`, o sea justo bajo la barra superior de TODAS las pantallas con sesión, sin cambiar la navegación; añade «· N por enviar» si hay registros guardados. **«Conexión recuperada»** (`AvisoConexionRecuperada`, montado en `(tabs)/_layout.tsx`): al volver la señal aparece ~6 s y, si se enviaron registros, dice «Se enviaron N registros automáticamente». Sin botón de sincronizar.
- **Envío automático** (`api/sincronizador.ts`, lo dispara `MonitorCampo` al abrir la app, al volver a ella, cada 30 s y EN CUANTO la conexión pasa de «sin conexión» a «en línea»): `sincronizarTodo(token, idUsuario)` envía en este orden: jornada → llegadas → acciones de los equipos → demoras → trabajo del equipo (`colaTrabajo`) → evidencias (fotos/videos; la IA los valida al llegar) → gastos → guardados del asistente. Si un paso se queda sin señal no se intentan los siguientes; uno que falla por otra causa no frena a los demás; solo corre una ejecución a la vez. `contarPendientes()` suma todas las colas.
- **Descarga del día** (`api/descargaDelDia.ts`, la primera vez que se abre la app con señal cada día por técnico, y al volver la señal si aún no se pudo): guarda en el teléfono la agenda, el detalle y el checklist de salida (formatos, contactos) de cada OS de hoy o en curso (hasta 12), la llegada, las demoras, los objetivos y, por equipo (hasta 24), el trabajo, los ensayos, la cabecera del informe, las evidencias y el correlativo reservado (solicitud), además de los catálogos, la jornada, el resumen del menú, los tickets de correlativos y los procedimientos. Solo reutiliza las consultas de siempre; lo que el servidor niega (p. ej. un equipo aún no iniciado) se omite. Deja el marcador `descargaDelDia` (fecha + hora; se reintenta pasados 15 min si algo quedó sin bajar) y el Menú muestra «Accesos operativos · datos del día descargados HH:mm».
- **Agenda, detalle y checklist ahora se ven sin señal** (`obtenerServiciosProgramadosConRespaldo`, `obtenerDetalleServicioConRespaldo`, `obtenerChecklistSalidaConRespaldo` en `api/servicios.ts`); con búsqueda sin señal se filtra la agenda guardada en el teléfono.
- **Trabajo del equipo sin señal** (variables ambientales, ensayos y cabecera del informe, `api/colaTrabajo.ts`): ver el comentario de ese archivo.
- **Fuera de esta entrega:** correlativo reservado usado sin señal, Hard Stop / finalizar el equipo y la constancia sin señal (siguen exigiendo conexión), y registrar un equipo nuevo (NEW). Marcar el checklist de salida y la firma también exigen conexión.

### HU-18 · Trabajo del equipo sin conexión (`api/colaTrabajo.ts`, `utilidades/trabajoPendiente.ts`, `hooks/useTrabajoPendiente.ts`)
Variables ambientales (HU-09), Ensayos y Calibración (HU-10) y Cabecera del informe (HU-15) se guardan en el teléfono cuando falla la señal y se envían solos (`sincronizarTrabajo`, llamado por `api/sincronizador.ts`). Es un pendiente por documento (tipo + técnico + OS + equipo): variables y ensayos se reemplazan; la cabecera se funde por secciones (la última versión de cada sección gana). Orden de envío: variables → ensayos → cabecera. Las variables envían su `capturadoEn` (el servidor lo respeta dentro de 24 h); ensayos y cabecera quedan con la hora del envío. Los cálculos (E, EMP, conformidad, error crítico) se muestran con los de `utilidades/ensayos.ts` y el servidor los vuelve a calcular. Se guardan en `cola-trabajo-{idUsuario}.json` (carpeta de documentos); sin módulo de archivos no se guarda nada y la pantalla mantiene «exige conexión». Una regla de negocio rechazada al enviar descarta el pendiente y avisa con el equipo y la OS; sin señal se conserva. Siguen exigiendo conexión: finalizar el equipo (Hard Stop), generar el informe, fotos de fallas, registrar la llamada al encargado, pre-informe, correlativo y constancia. Sin cambios de backend.

**Cierre provisional sin señal (contingencia):** con las etapas completas en el teléfono (las fotos pueden estar «en cola»), «Finalizar trabajo en equipo» sin señal ofrece el *cierre provisional* (`cerrarEquipoProvisional`, tipo `cierre` de `colaTrabajo.ts`). El equipo y el servicio siguen a la vista con el aviso «Cierre provisional guardado». Al volver la señal el sincronizador envía en este orden: jornada previa → llegadas → equipos → demoras → trabajo → evidencias → **cierres** (`POST …/informe` con `X-TW-Capturado-En`; el servidor vuelve a validar el Hard Stop) → firmas → salida de planta → gastos → guardados. Si el servidor acepta el cierre, la app avisa «Ya puedes cerrar el servicio OS-…» (`MonitorCampo`): revisar la firma de informes y generar la constancia. Si lo rechaza (falta algo), se descarta con el motivo. Generar la constancia sigue exigiendo conexión. Sin cambios de backend.

## Reemplazo de equipos con aprobación de Jefatura

Escanear el QR de un equipo que ocuparía el lugar de otro **no lo cambia**: crea una solicitud y el cambio se aplica cuando Jefatura la aprueba.
Agregar un equipo como objetivo nuevo (todos los objetivos ya iniciados) no pide aprobación.

Desde «Objetivos de hoy», **Cambiar equipo** (parámetro `objetivo`) vale para cualquier objetivo no finalizado y sin informe generado, aunque ya esté iniciado o con
ingreso: al aprobarse **empieza de cero** (lo del equipo anterior queda dado de baja). Script: `database/_aplicar_reemplazo_equipo_iniciado.sql`.

| Método y ruta | SP | Detalle |
| --- | --- | --- |
| `POST api/movil/servicios/{idOs}/ingresos/agregar?codigo=&verificar=&objetivo=` | `SP_AgregarEquipoExistenteOsMovil` | `requiereAprobacion = true` cuando es un reemplazo (con `verificar=false` crea la solicitud) |
| `GET api/movil/aprobaciones` | `SP_ObtenerAprobacionesExtraMovil` | incluye `tipo = reemplazo` (`id` = id de la solicitud) |
| `GET api/movil/aprobaciones/reemplazos/{id}` | `SP_ObtenerAprobacionDetalleMovil` | equipo actual y escaneado |
| `PUT api/movil/aprobaciones/reemplazos/{id}` | `SP_ResolverReemplazoEquipoMovil` | `{ aprobar, comentario }`, comentario obligatorio al rechazar |

Tabla `reemplazo_equipo_os` (migración 141). Script: `database/_aplicar_reemplazo_equipo_aprobacion.sql`.

## Actualización del equipo por diferencia en la placa

Si la IA lee en la placa una serie distinta a la del equipo, la foto se rechaza y el técnico puede forzarla. **El equipo cambia recién cuando Jefatura
aprueba esa evidencia** (`SP_ResolverEvidenciaForzada` → `SP_AplicarPlacaForzada`):

- La serie es de otro equipo del cliente: ese equipo pasa a ser el del objetivo y recibe las fotos y datos ya registrados.
- La serie no existe: se corrigen serie, marca, modelo y capacidad de la ficha actual con lo leído en la placa.

En ambos casos queda en `equipo_historial`. Antes de decidir, el detalle de la aprobación muestra qué cambiará (`SP_EvaluarPlacaForzada`).
Script: `database/_aplicar_equipo_por_placa.sql`.

## Verificación de la misma balanza

La foto **Inicial** es la referencia. En `encendido`, `desmontaje`, `abierto`, `prueba` y `final` el servidor envía a la IA la Inicial junto con la toma; si se ve
claramente otro equipo, la toma se rechaza con «No parece la misma balanza…». Se puede repetir o forzar sin detener el trabajo; al forzarla queda anotada en las
observaciones del equipo (`os_equipo_observacion`). La app pide tomar la Inicial antes que esas tomas. Script: `database/_aplicar_misma_balanza.sql`.

**Diseño de la cabecera según el trabajo y descarga desde Jefatura.** `SP_ObtenerCabeceraInformeMovil` devuelve `formato`: mantenimiento preventivo o calibración → «mantenimiento» (hoja *Informe de Mantenimiento y Ajuste*); cualquier otro trabajo → «servicio» (hoja *Informe de Servicio*). El trabajo sale del tipo de intervención del equipo en la OS; si no lo tiene, del concepto del servicio; si no, del tipo de servicio de la OS. La hoja (con el logo) es la ÚNICA página de los tres PDF; si lo registrado no entra, se reduce. No imprimen anexo, variables ambientales ni tablas de ensayo aparte. Los tres PDF son: pre-informe, formato de campo y copia de Jefatura. La hoja está en el servidor (`HojaCabeceraPdf`) y sin señal en el teléfono (`utilidades/hojaCabeceraHtml.ts`): al cambiar una hay que cambiar la otra.

- `GET api/movil/jefatura/servicios/{idOs}/cabeceras` (`SP_ListarCabecerasJefaturaMovil`): equipos del servicio y si ya tienen cabecera.
- `GET api/movil/jefatura/servicios/{idOs}/equipos/{idOsEquipo}/cabecera/pdf` (`SP_ObtenerCabeceraInformeJefaturaMovil`): PDF con lo que el técnico lleva guardado; no exige la cabecera completa. Si el equipo todavía no tiene informe, entrega la hoja para llenar a mano (la misma del técnico).
- Mismo alcance que el Seguimiento del servicio (`SP_ValidarServicioJefaturaMovil`): menú de Jefatura, servicio de hoy y del área del jefe.

**Viático y gasto.** El **viático** es lo que asigna Jefatura y el técnico rinde (origen `viatico`). El **gasto** es lo que registra aparte (origen `reembolso`, `fuera_rendicion = 1`): no descuenta el "por rendir" ni entra en el saldo de la rendición, no bloquea su cierre y, al aprobarlo, se avisa a Contabilidad para pagarlo (migración 143; las rendiciones ya cerradas no se recalculan). Los dos quedan `pendiente` hasta que el Jefe de Operaciones los aprueba, observa o rechaza.

**Gastos sobre OS / OM finalizadas.** `GET api/movil/viaticos/ordenes` (`SP_ObtenerOrdenesGastoMovil`) lista las OS u OM del técnico (OM = `orden_servicio.tipo = 'OM'`) de los últimos 180 días, incluidas las finalizadas. `SP_RendirGastoMovil` acepta un gasto sobre ellas aunque no tengan programación confirmada o la rendición esté cerrada. En el gasto la fecha y hora (`fecha_gasto`, `hora_gasto`) las pone la app al enviar y no se editan al corregir; en el viático el técnico indica la fecha. En una orden finalizada (o con rendición cerrada) se notifica al Jefe de Operaciones, al jefe del área y al técnico. Scripts: `_aplicar_gastos_finalizadas.sql` y `_aplicar_gasto_aparte_de_viatico.sql`.

## Firma por informe (HU-17)

Cada informe generado tiene su propia firma: la `clave` de `firma-informes/{clave}/…` es del informe (nombre, cargo y N° interno del informe), así que un informe nuevo
nace pendiente. Si se marcan varios del mismo responsable, la app repite la llamada con el mismo trazo (o la misma foto) por cada clave; el link y el QR firman un solo informe.
La firma del cliente en la constancia sigue cubriendo los informes que estén pendientes en ese momento. Script: `database/_aplicar_firma_por_informe.sql`.

## Progreso Guardado: depuración e informes por firmar (HU-21)

Sin endpoints nuevos (`api/pendientesTecnico.ts`). Al entrar (menú y lista) se consulta `servicios/{idOs}/objetivos` por cada orden con avances guardados y se quitan los
equipos completados o que ya no son un objetivo. «Informes por firmar» usa la agenda (`servicios`) y `servicios/{idOs}/firma-informes` de las órdenes con informes (máx. 10).

## Programación parcial (una OS atendida en varias visitas)

El back entrega la agenda (`GET api/movil/servicios`) con **una fila por visita** (`idProgramacion`, `codigoProgramacion`, `nVisita`, `totalVisitas`); en una OS que se atiende entera esos campos llegan en null y nada cambia.

- **Visita abierta**: la app recuerda por OS la fila que el técnico tocó (`src/api/visita.ts`). Desde el menú (próximo servicio) o una notificación se suelta, el back elige la visita (hoy → la próxima → la última) y la app adopta la que venga en la respuesta.
- **Endpoints que reciben `?idProgramacion=`**: detalle, `checklist` (GET y PUT), `solicitar-autorizacion`, `demoras` (GET y POST), `iniciar-traslado`, `llegada` (GET y POST), `objetivos`, `equipos/qr`, `equipos/nuevo` (POST), `ingresos/agregar`, todo `firma-informes/*` y todo `constancia/*` (incluidos los enlaces de firma). Lo agrega la capa de API: las pantallas siguen trabajando con el `idOs`.
- **Firma y constancia exigen la visita** en una OS por visitas. Si la app aún no la conoce y el back responde «indica la visita», lee el detalle y repite la petición una vez.
- **Sin conexión**: detalle, checklist, demoras, llegada, objetivos, firmas y constancia se guardan por visita (`<clave>.<idOs>.v<idProgramacion>`). Una llegada o una demora en cola guarda la visita en la que se hizo y se envía a esa.
- **Descarga del día**: baja cada visita de la agenda con su `idProgramacion`, sin cambiar la visita que el técnico tiene abierta.

## Detalle Serv. según el tipo de equipo (informe de mantenimiento)

En una OS, la pestaña Detalle Serv. de la cabecera cambia con el tipo de equipo: Laboratorio, Sobremesa, Unicelda, Plataforma, Camiones, Determinadora de humedad u Otros. Qué muestra cada uno está en `src/utilidades/formatoEquipo.ts`; en una OM (calibración) la pestaña no cambia.

- Lo propio del tipo viaja en `detalle.formato` de `GET` y `PUT .../cabecera-informe` (`FormatoEquipoInformeMovilDto`) y se guarda dentro de `informe_tecnico.detalle_servicio`: no necesita migración.
- El tipo del formato no es la clasificación del equipo (`CLASIFICACION_EQUIPO`): la clasificación solo lo preselecciona.
- Ensayos y Calibración: mientras no haya lecturas, la forma de plato arranca con la elegida en Detalle Serv. de una determinadora de humedad.

## Ingreso de equipos: objetivo de destino y datos de pesaje

- QR de un equipo fuera de la lista: la app pide elegir el objetivo y llama a `POST api/movil/servicios/{idOs}/ingresos/agregar?objetivo={idOsEquipo}` (solicitud de reemplazo para Jefatura).
- `POST api/movil/servicios/{idOs}/equipos/nuevo` acepta además, todos opcionales: `idOsEquipoObjetivo`, `capacidad`, `divisionEscala`, `divisionVerificacion` (número con unidad `mg|g|kg|t`, p. ej. `30 kg`). Con `idOsEquipoObjetivo` no crea un objetivo: crea la solicitud de reemplazo y responde `requiereAprobacion = true`.
- Tablas: `equipo_cliente` (`alcance_maximo`, `division_minima`, `division_verif`, `division_verif_igual`) y `reemplazo_equipo_os`. SP: `SP_RegistrarEquipoNuevoMovil`, `SP_ResolverReemplazoEquipoMovil` (aprueba un equipo en borrador registrado en esa OS), `SP_PesosEquipo` (en un equipo registrado en campo manda su propia capacidad). Script: `database/_aplicar_ingreso_equipo_objetivo.sql`.

## Cierre de una OS / OM con objetivos sin terminar

| Endpoint | SP | Tablas |
|---|---|---|
| `GET api/movil/servicios/{idOs}/cierre-anticipado` | `SP_ObtenerCierreOsMovil` | `cierre_os_solicitud`, `os_equipo`, `informe_tecnico` |
| `POST api/movil/servicios/{idOs}/cierre-anticipado` `{ motivo }` | `SP_SolicitarCierreOsMovil` | `cierre_os_solicitud`, `notificacion` |
| `GET / PUT api/movil/aprobaciones/cierres/{id}` `{ aprobar, comentario }` | `SP_ObtenerAprobacionDetalleMovil` / `SP_ResolverCierreOsMovil` | `orden_servicio`, `programacion`, `os_equipo`, `cierre_os_solicitud` |

Pedir el cierre no cambia la orden. Al aprobarlo, la OS y sus programaciones activas quedan `finalizada` (no se puede retomar) y un equipo en ejecución queda pausado. Script: `database/_aplicar_cierre_os_aprobacion.sql`.

## Reprogramar lo pendiente de la visita (misma OS / OM)

| Endpoint | SP | Tablas |
|---|---|---|
| `GET api/movil/servicios/{idOs}/reprogramacion` | `SP_ObtenerReprogramacionMovil` (+ `SP_ArmarPendientesVisitaMovil`) | `reprogramacion_os_solicitud`, `programacion_equipo`, `informe_tecnico` |
| `POST api/movil/servicios/{idOs}/reprogramacion` `{ fecha, horaInicio, horaFin, motivo }` | `SP_SolicitarReprogramacionMovil` | `reprogramacion_os_solicitud`, `notificacion` |
| `GET / PUT api/movil/aprobaciones/reprogramaciones/{id}` `{ aprobar, comentario }` | `SP_ObtenerAprobacionDetalleMovil` / `SP_ResolverReprogramacionMovil` | `programacion_equipo`, `os_equipo`, `reprogramacion_os_solicitud` |

Al cerrar la jornada con objetivos sin concluir (pantalla Constancia, junto a «Terminar y cerrar el servicio») el técnico propone otra fecha para lo pendiente (fecha posterior a hoy en Lima, horario y motivo). Es la MISMA orden: no se crea otra OS / OM. Aparece en Aprobaciones del jefe del área (tipo `reprogramacion`, cuenta en el menú de Jefatura). Pedirla no cambia nada. **Al aprobarla** los objetivos de la visita que siguen sin informe generado salen de esa visita (`programacion_equipo.eliminado_en`): conservan todo lo avanzado (informe, ensayos, fotos; los que estaban en proceso quedan pausados), la visita puede cerrarse con sus firmas y constancia, y esos equipos quedan como pendientes por programar de la misma orden; se avisa al técnico, al personal de la OS y a Programación (Operaciones con `prog_bandeja`) con la fecha propuesta. **No depende de `PROGRAMACION_PARCIAL`**: la visita de la que salen los objetivos es la del técnico (`SP_ResolverVisitaReprogramacionMovil`: por visitas si el parámetro está en 1; si no, la programación vigente de la OS). En la intranet, **Programación Operativa › Pendientes** (`SP_ObtenerPendientesProgramacion`, base `SP_ArmarBaseProgramacion`) muestra esa OS/OM como «Pendiente por programar» (`reprogramacion_pendiente = 1`) con la fecha y el horario que propuso el técnico y `equipos_por_programar`; también cuenta en las tarjetas y en el tab. Solo cambia para las OS con una reprogramación aprobada; el resto de la programación no se toca. Con el parámetro apagado esa fila no ofrece «Programar» (`puede_programar = 0`, la OS ya tiene su programación activa): crear la nueva visita con `SP_CrearProgramacion` requiere encender la programación parcial. Script: `database/_aplicar_reprogramacion_pendientes.sql`.

### Aprobar desde el Centro de Notificaciones de la intranet

Las solicitudes de reprogramación de pendientes y de cierre de orden pedidas desde campo dejan al encargado del área una notificación `aprobacion_pendiente` (prioridad alta; módulo `programacion` o `control_campo`; `clave_alerta = 'aprobacion:<reprogramacion|cierre>:<idSolicitud>'`), que ya sale en la bandeja de la intranet. Para decidir desde ahí (el front la lee con estos dos endpoints, `[Authorize]` del usuario de la intranet; una notificación ajena responde «no encontrada»):

| Endpoint | SP |
|---|---|
| `GET api/notificaciones/{idNotificacion}/aprobacion` → `{ tipo, idSolicitud, estado, puedeResolver, idOs, numeroOs, tecnico, titulo, detalle, motivo, comentario, resueltoPor }` | `SP_ObtenerAprobacionNotificacion` |
| `PUT api/notificaciones/{idNotificacion}/aprobacion` `{ aprobar, comentario }` (comentario obligatorio al rechazar, ≤ 500) | `SP_ResolverAprobacionNotificacion` → `SP_ResolverReprogramacionMovil` / `SP_ResolverCierreOsMovil` |

`puedeResolver` = sigue pendiente y el usuario es el encargado del área de la RQ (o supervisión general). Mismas reglas, avisos y auditoría que en la app. Al resolverse, la notificación queda leída. Falta la acción en el front de la intranet (Angular): botones Aprobar / Rechazar con comentario en el panel de detalle cuando `tipo = aprobacion_pendiente` y `puedeResolver`.

## Reloj marcador: qué se puede marcar

Primero `inicio_labores`. Desde ahí quedan libres `inicio_refrigerio` (opcional) y `salida_planta`, en cualquier orden. Durante el refrigerio solo se acepta `fin_refrigerio`. `fin_labores` exige la salida de planta.
El estado sale de qué marcaciones hay, no de cuántas (`SP_EstadoJornadaMovil`, `SP_ArmarSeguimientoOperativo` y `utilidades/jornada.ts` en la app). `siguiente` es solo el paso sugerido. Script: `database/_aplicar_reloj_marcador_libre.sql`.

## Informes y Certificados: OS / OM finalizada en solo lectura

| Endpoint | SP | Tablas |
|---|---|---|
| `GET api/movil/jefatura/informes/{id}/orden` | `SP_ObtenerOrdenRevisionMovil` | `orden_servicio`, `os_equipo`, `informe_tecnico`, `os_constancia` |

Una OS entrega informes y una OM un certificado por equipo: en una OM la misma respuesta trae `certificados` (de `SP_ArmarBaseCertificadosOm`, los datos de la pestaña Certificados de la intranet) y la app los muestra con esa forma, esté o no finalizada.

Con la orden `finalizada` o su constancia cerrada, la app muestra todo lo trabajado y no permite aprobar ni observar: `SP_AprobarInformeMovil` y `SP_ObservarInformeMovil` lo rechazan. En la intranet no cambia nada. Script: `database/_aplicar_orden_finalizada_solo_lectura.sql`.

## Hoja de una OM: el certificado

La hoja que se descarga de la cabecera depende del tipo de orden: en una OS es el informe (STW10-01 / STW11-01) y en una OM es el certificado de calibración (o la constancia de verificación, según el tipo de certificado del ticket). Lo dibujan `HojaCertificadoPdf` en el servidor y `hojaCertificadoHtml.ts` en la app, y sale por los mismos sitios: pre-informe, formato para llenar a mano, sin señal, Jefatura y firma del cliente.

`SP_ObtenerCabeceraInformeMovil` devuelve para ello las columnas `cert_*` (N°, tipo, temperatura, humedad, patrón y método), que llegan en `datos.certificado`. Script: `database/_aplicar_certificado_om_hoja.sql` (antes de desplegar el back).
