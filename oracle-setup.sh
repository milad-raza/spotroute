#!/usr/bin/env bash
# Oracle Cloud Always-Free VM bootstrap for Spotroute.
#
# Run this on your Oracle Cloud VM (Ubuntu / Debian / Oracle Linux).
#
# Steps performed:
#   1. Checks available disk space and memory
#   2. Installs Docker & Docker Compose if not installed
#   3. Opens port 80 & 443 in OS firewall (iptables / ufw)
#   4. Generates a secure random DJANGO_SECRET_KEY in .env
#   5. Launches the app using `docker compose up -d --build`
#
# To run:
#   chmod +x oracle-setup.sh
#   ./oracle-setup.sh

set -euo pipefail

echo "=========================================="
echo "    Spotroute Oracle Cloud Setup"
echo "=========================================="

echo "==> 1. Checking system resources..."
echo "--- Disk Space ---"
df -h /
echo "--- Memory ---"
free -h

# Check if available disk space on / is at least 3GB
AVAIL_KB=$(df / --output=avail | tail -n 1)
if [ "$AVAIL_KB" -lt 3000000 ]; then
    echo "WARNING: Less than 3GB free disk space available! Docker build might run out of space."
    echo "Consider cleaning up old images or logs: docker system prune -a"
fi

echo ""
echo "==> 2. Checking Docker installation..."
if ! command -v docker &> /dev/null; then
    echo "Docker not found. Installing Docker..."
    sudo apt-get update -qq
    sudo apt-get install -y -qq ca-certificates curl gnupg git
    sudo install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    sudo chmod a+r /etc/apt/keyrings/docker.gpg
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs 2>/dev/null || echo 'jammy') stable" \
        | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
    sudo apt-get update -qq
    sudo apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    sudo usermod -aG docker "$USER" || true
    echo "Docker installed successfully."
else
    echo "Docker is already installed ($(docker --version))."
fi

# Ensure docker service is running
sudo systemctl enable --now docker || sudo service docker start || true

echo ""
echo "==> 3. Configuring firewall (ports 80 & 443)..."
# Oracle Cloud Ubuntu instances have iptables rules by default in addition to Security Lists
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || true
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || true
if command -v netfilter-persistent &> /dev/null; then
    sudo netfilter-persistent save || true
fi
if command -v ufw &> /dev/null; then
    sudo ufw allow 80/tcp 2>/dev/null || true
    sudo ufw allow 443/tcp 2>/dev/null || true
fi

echo ""
echo "==> 4. Setting up .env configuration..."
if [ ! -f .env ]; then
    SECRET=$(python3 -c "import secrets; print(secrets.token_urlsafe(50))" 2>/dev/null || tr -dc 'a-zA-Z0-9' < /dev/urandom | head -c 50)
    cat > .env <<EOF
DJANGO_SECRET_KEY=${SECRET}
DJANGO_DEBUG=0
DJANGO_ALLOWED_HOSTS=*
DJANGO_CORS_ALLOW_ALL=1
PORT=8000
EOF
    echo "Created .env with freshly generated DJANGO_SECRET_KEY."
else
    echo ".env already exists, keeping current configuration."
fi

echo ""
echo "==> 5. Building and starting Spotroute containers..."
if docker compose version &> /dev/null; then
    sudo docker compose up -d --build
else
    sudo docker-compose up -d --build
fi

echo ""
echo "=========================================="
echo "    Spotroute is now up and running!     "
echo "=========================================="
echo ""
echo "Check container status:"
echo "    sudo docker compose ps"
echo ""
echo "Test endpoint locally:"
echo "    curl -I http://localhost/api/health/"
echo ""
echo "NOTE: Make sure Oracle Cloud VCN Security List has Ingress Rules for:"
echo "      - Port 80  (HTTP)  from 0.0.0.0/0"
echo "      - Port 443 (HTTPS) from 0.0.0.0/0"
echo ""
echo "You can now open your browser and visit: http://<YOUR_ORACLE_PUBLIC_IP>/"
