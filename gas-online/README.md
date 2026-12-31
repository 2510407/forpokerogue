# GAS v0.4.0 — online engine overlay

Requires authorization to use the official account API from your deployment. Browser requests are sent directly to the official HTTPS endpoint; this project does not relay credentials, alter Origin, or bypass CORS. Google/Discord OAuth callbacks may not support external web apps; normal username/password login is subject to the official service's supported authentication and version.

## Install

1. In GitHub Actions run **Build authorized online engine only** (triggered automatically by this commit), then download the single `GAS-online-engine.zip` artifact.
2. Upload the ZIP (not extracted) to the same Drive folder as the existing original packs.
3. Replace Apps Script `Code.gs` and `Index.html` with the current files in `gas-fast/`. Set `PACK_FOLDER_ID` only on the declaration line.
4. Redeploy the existing Apps Script web app to a new version.
5. Select **온라인 엔진 설치** once. Do not press the original Drive pack installer.
6. Select **온라인 로그인 모드**. A credential-free direct connection check runs before the online engine starts. If the official server does not allow access from this browser, use Guest mode; no proxy workaround is included.

Guest mode and its original Drive packs are preserved. The new archive is a separate content-addressed JS/CSS engine overlay pinned to the exact base pack's manifest digest and upstream source commit. The installation validates every pack's size and SHA-256 hash, and writes its separate manifest only when all overlay pieces are present.

## Build boundaries

The workflow checks out only source/configuration and grammar code at the original revisions, derives empty namespace markers from the original pack's file-name metadata, and does not initialize the asset submodule or fetch any image/audio assets. Only compiled JS/CSS are in the patch; existing user-provided base resources are reused. Placeholder locale data is never packaged. Original open-source source: https://github.com/pagefaultgames/pokerogue/tree/809501c5d308e52722dad17b92bf6717225a4360 (AGPL-3.0-only).

This does not confirm whether the official server accepts this particular browser origin or whether all authentication flows work. Guest and online saves are separate; no save migration is performed.
