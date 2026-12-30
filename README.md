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