# Invitaciones a proveedores: configuración en Supabase (una sola vez)

1. **Plantilla del mail «Invite user»** (Authentication → Emails → Templates). Reemplazar el link por:
   ```
   <h2>Te invitamos al Portal de Proveedores</h2>
   <p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite">Crear mi contraseña</a></p>
   ```
   Hacer lo mismo con «Reset password» usando `type=recovery`.
2. **Site URL** (Authentication → URL Configuration): la URL del portal en Vercel (y `http://localhost:3000` en local).
3. **SMTP propio** (Authentication → Emails → SMTP Settings). El SMTP por defecto de Supabase permite muy pocos mails por hora: con cientos de proveedores hay que configurar uno (Resend, SendGrid, el de la empresa).
4. **Variable de entorno `SUPABASE_SERVICE_ROLE_KEY`** en Vercel (solo servidor). Sin ella, «Importar e invitar» falla.
