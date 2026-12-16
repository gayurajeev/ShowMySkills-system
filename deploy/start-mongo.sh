#!/bin/bash
set -eu
umask 077
openssl rand -base64 756 > /tmp/sms-key
chown mongodb:mongodb /tmp/sms-key
exec docker-entrypoint.sh mongod --bind_ip_all --replSet sms --keyFile /tmp/sms-key
