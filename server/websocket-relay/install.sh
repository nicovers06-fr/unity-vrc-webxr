#!/usr/bin/env bash
# Installe (ou réinstalle) le relais en service systemd et vérifie sa santé.
# Idempotent : si le relais répond déjà sur /health, ne touche à rien.
# C'est ce script que le hook de reprise relance après un redémarrage de la
# machine (le /etc/systemd/system ne survit pas à un remplacement de VM,
# mais ce dossier dans ~/workspace, oui).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-18765}"
HOST="${HOST:-127.0.0.1}"
UNIT=vrchat-map-relay.service

if curl -fsS --max-time 3 "http://${HOST}:${PORT}/health" >/dev/null 2>&1; then
  echo "relais déjà en ligne sur ${HOST}:${PORT}"
  exit 0
fi

NODE="$(command -v node)"
cat > "/etc/systemd/system/${UNIT}" <<EOF
[Unit]
Description=Relais WebSocket de signalisation WebRTC — Éditeur de map Unity WebXR / VRChat
After=network.target

[Service]
Type=simple
WorkingDirectory=${DIR}
Environment=PORT=${PORT}
Environment=HOST=${HOST}
ExecStart=${NODE} ${DIR}/server.mjs
Restart=always
RestartSec=2
TimeoutStopSec=5
KillMode=control-group
MemoryMax=256M

[Install]
WantedBy=default.target
EOF

systemctl daemon-reload
systemctl enable "${UNIT}" >/dev/null
systemctl restart "${UNIT}"

for i in $(seq 1 20); do
  if curl -fsS --max-time 2 "http://${HOST}:${PORT}/health"; then
    echo
    echo "relais installé et en ligne (service ${UNIT}, redémarrage auto systemd)"
    exit 0
  fi
  sleep 0.5
done
echo "ÉCHEC : le relais ne répond pas après installation" >&2
systemctl status "${UNIT}" --no-pager -l -n 20 >&2 || true
exit 1
