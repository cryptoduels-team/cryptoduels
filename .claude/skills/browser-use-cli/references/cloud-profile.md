# browser-use Cloud & Profile Commands

For running browsers on remote infrastructure instead of locally.
Requires a `BROWSER_USE_API_KEY` (set via `cloud login` or env var).

## Cloud Browser

```bash
browser-use cloud login sk-abc123...              # save API key
browser-use cloud connect                          # provision cloud browser, then use normally
browser-use cloud connect --timeout 120            # custom timeout (seconds)
browser-use cloud connect --proxy-country US       # with geo proxy
browser-use cloud connect --profile-id <id>        # with saved cloud profile
browser-use state                                  # works same as local after connect
browser-use close                                  # disconnects AND stops cloud browser
browser-use cloud logout                           # remove API key
```

## Cloud API Passthrough

```bash
browser-use cloud v2 GET /browsers                             # list browsers
browser-use cloud v2 POST /tasks '{"task":"...","url":"..."}'  # create task
browser-use cloud v2 poll <task-id>                           # poll until done
browser-use cloud v2 --help                                    # show API endpoints
```

## Profile Sync (upload local Chrome cookies to cloud)

```bash
browser-use profile list                                              # list local browsers/profiles
browser-use profile sync --all                                        # sync all profiles to cloud
browser-use profile sync --browser "Google Chrome" --profile "Default"  # sync specific profile
browser-use profile inspect --browser "Google Chrome" --profile "Default"  # inspect cookies locally
browser-use profile update                                            # update profile-use binary
```

API key stored in `~/.browser-use/config.json` with `0600` permissions.
