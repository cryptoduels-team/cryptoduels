# Cloud & Infrastructure Hunting

## S3 Public Listing
```bash
aws s3 ls s3://target-bucket --no-sign-request
for name in target target-backup target-assets; do
  curl -s -o /dev/null -w "$name: %{http_code}\n" "https://$name.s3.amazonaws.com/"
done
```

## Firebase Open Rules
```bash
curl -s "https://TARGET-APP.firebaseio.com/.json"
```

## Exposed Admin Panels
```bash
# Jenkins
curl -s "https://jenkins.target.com/api/json" | jq '.jobs[].name'
curl -s "https://jenkins.target.com/script"  # Script console

# Grafana
curl -s "https://grafana.target.com/api/search" | jq '.[].title'

# Kubernetes API
curl -sk "https://target.com:6443/api/v1/namespaces"
curl -sk "https://target.com:6443/api/v1/pods"
```

## Spring Actuators
```bash
curl -s "https://target.com/actuator/env" | jq '.propertySources[].properties'
curl -s "https://target.com/actuator/heapdump" -o heapdump
```

## Quick Wins
- [ ] Subdomain takeover (`subjack`, `subzy`)
- [ ] Exposed `.git` (`/.git/config`)
- [ ] Exposed `.env` files
- [ ] Default credentials on admin panels
- [ ] JS secrets (SecretFinder)
- [ ] CORS misconfig
- [ ] GraphQL introspection
- [ ] Spring actuators
- [ ] Firebase open read
