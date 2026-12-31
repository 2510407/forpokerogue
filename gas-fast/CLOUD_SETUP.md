# v0.5.0 — existing private cloud account

This is an account/storage adapter for an already installed, authorized local engine. It does not install or modify game assets, and it does not contact or proxy the official account API.

1. Replace the Apps Script project's Code.gs and Index.html with the two files in this directory. Preserve the existing PACK_FOLDER_ID (or reuse the private configured copy).
2. In Project Settings > Script properties set PR_SUPABASE_URL to the existing Supabase project URL and PR_SUPABASE_PUBLISHABLE_KEY to its publishable or legacy anon key. Never use a service_role or secret key. Do not create a new Supabase project or rerun its SQL.
3. Deploy > Manage deployments > Edit > New version > Deploy. Grant the normal external request permission if prompted. Keep the existing deployment and Drive folder.
4. Select 기존 Trainer 계정 로그인, enter the old Trainer ID and password (a V13 email is also accepted), and check the displayed save revision. The app verifies the gzip/SHA-256 saved map. Back up the original data, then select 기존 세이브로 시작.
5. By default cloud mode is read-only. Check progress, collections and session slots in the current engine; only then enable cloud sync in its own overlay. It saves changed data every 20 seconds, using the existing pr_save_game RPC with optimistic revision matching. Use 지금 저장 and wait for confirmation before closing. A revision conflict or failed write stops synchronization; download a backup, reload, and check before trying again.
6. Guest data remains untouched; a signed-in run uses isolated memory. Account switching requires a refresh. If a save is missing, uncertain, corrupt or incompatible, the adapter refuses automatic initialization or write. The backup from a prior revision can be viewed read-only.

Existing account tables: pr_trainer_profiles and pr_cloud_saves. No schema changes, password resets, new registrations, or custom shop/mail/RP functionality are included. Old custom gameplay features and saves from another engine version may not be compatible. The built-in game may still show Guest; the independent overlay displays the private account. No production credentials are committed.

Validation: mocked login, token-scoped reads, RPC revision conflict, gzip hash verification and separate storage. Live account authentication and gameplay must be checked in the deployed web app.
