#!/bin/bash
set -e

echo "=== Configuring EchoLink Azure VM Kernel & Limits ==="

# 1. Expand conntrack table (critical for handling >7,000 concurrent sockets)
sudo sysctl -w net.netfilter.nf_conntrack_max=131072
sudo grep -q "nf_conntrack_max" /etc/sysctl.conf || echo "net.netfilter.nf_conntrack_max = 131072" | sudo tee -a /etc/sysctl.conf

# 2. Tune TCP backlog and ephemeral port range
sudo sysctl -w net.core.somaxconn=4096
sudo grep -q "net.core.somaxconn" /etc/sysctl.conf || echo "net.core.somaxconn = 4096" | sudo tee -a /etc/sysctl.conf

sudo sysctl -w net.ipv4.tcp_max_syn_backlog=8192
sudo grep -q "tcp_max_syn_backlog" /etc/sysctl.conf || echo "net.ipv4.tcp_max_syn_backlog = 8192" | sudo tee -a /etc/sysctl.conf

sudo sysctl -w net.ipv4.ip_local_port_range="1024 65535"
sudo grep -q "ip_local_port_range" /etc/sysctl.conf || echo "net.ipv4.ip_local_port_range = 1024 65535" | sudo tee -a /etc/sysctl.conf

# 3. Add 2GB swap space if none exists (prevents OOM on B1s 1GB RAM VM)
if [ $(free -m | awk '/Swap/ {print $2}') -eq 0 ]; then
    echo "Creating 2GB swapfile..."
    sudo fallocate -l 2G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
    sudo chmod 600 /swapfile
    sudo mkswap /swapfile
    sudo swapon /swapfile
    echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab
fi

# 4. Set file descriptor limits
sudo grep -q "nofile 65535" /etc/security/limits.conf || cat <<EOF | sudo tee -a /etc/security/limits.conf
* soft nofile 65535
* hard nofile 65535
root soft nofile 65535
root hard nofile 65535
EOF

# 5. Fix permissions for Nginx static serving
sudo chmod -R o+rX /var/www/echolink/public

# 6. Display verified limits
echo "=== Setup Complete. Verification: ==="
free -m
sudo sysctl net.netfilter.nf_conntrack_max
ulimit -n
