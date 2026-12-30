# Solicitudes CB

Aplicación independiente para gestionar solicitudes de permisos de Agroindustrias Cayo Blanco.

## Alcance

- Registro de solicitudes por capataces para cualquier colaborador.
- Firma del colaborador y del capataz durante el registro.
- Flujo secuencial: administrador asignado y luego Recursos Humanos.
- Visibilidad por rol: capataz (solicitudes registradas por él), administrador (solicitudes asignadas) y RR. HH. (todas).
- Histórico, filtros y exportación de PDF individual y masiva.

## Arquitectura

- Frontend independiente del portal de empleados.
- Supabase PLATANITO como backend, con perfiles y tablas aislados para este módulo.
- Las decisiones y cambios de estado deben ejecutarse mediante lógica de servidor de confianza.
- Las credenciales privilegiadas de Supabase nunca deben exponerse en el navegador.

## Estado inicial

La base de datos del módulo cuenta con las tablas permit_profiles, permit_requests y permit_audit_log, con RLS habilitado y políticas iniciales. La aprobación y el aprovisionamiento seguro de usuarios deben implementarse antes de habilitar el sistema en producción.

## Configuración

No guardar secretos en Git. Usar variables de entorno locales y mantener un archivo .env.example sin credenciales reales.

## Segunda etapa: formulario y firmas

- El capataz puede abrir un formulario de solicitud.
- El formulario incluye colaborador, tipo de permiso, administrador responsable, motivo, fechas y rango horario opcional.
- Se capturan las firmas manuscritas de colaborador y capataz en el dispositivo.
- El registro se envía con estado inicial pendiente de administrador.
- La selección de colaboradores se limita a registros activos del directorio mediante una política RLS de solo lectura.
- La política aplicada está documentada en `supabase/policies/employee-directory-read.sql`.

### Requisitos pendientes para probar registros reales

Actualmente el proyecto no tiene colaboradores activos en `employee_directory`, ni perfiles activos de capataz o administrador en `permit_profiles`. RR. HH. debe cargar el directorio y aprovisionar los perfiles mediante un proceso de servidor seguro antes de realizar pruebas de extremo a extremo.

La captura de firma en pantalla registra una imagen de la rúbrica y no equivale por sí sola a una firma electrónica certificada.
