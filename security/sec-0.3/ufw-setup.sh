#!/usr/bin/env bash
# Firewall & sinkronisasi waktu untuk host Linux VM (sec-0.3)
set -euo pipefail

sudo timedatectl set-ntp true
timedatectl status

sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp comment "SSH key-only"
sudo ufw allow 80/tcp comment "HTTP redirect ke HTTPS"
sudo ufw allow 443/tcp comment "HTTPS reverse proxy MTM Solusindo"
sudo ufw deny 3000/tcp comment "Blokir akses langsung Next.js"
sudo ufw deny 5432/tcp comment "Blokir akses langsung PostgreSQL"
sudo ufw --force enable
sudo ufw status verbose
