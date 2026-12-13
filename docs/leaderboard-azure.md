# Ranglijst Dagpuzzel op Azure

De ranglijst van de Dagpuzzel draait als Azure Function App (Node 20, programming model v4) op Azure Table Storage. Code: `api/`.
Zolang `LB_API` in `src/leaderboard-config.js` leeg is, staat de ranglijst uit en ziet niemand er iets van.

## Hoe het werkt

| endpoint | wat |
|---|---|
| `POST /api/answer` `{deviceId, nick?, day, puzzleIndex, choice}` | De server beoordeelt de keuze zelf (`api/grades.json`). Alleen vandaag of gisteren (Amsterdam), alleen de puzzel van die dag, alleen het eerste antwoord (een tweede geeft hetzelfde antwoord terug, `dup: true`). Antwoord: `{grade, points, rank, nick}` |
| `GET /api/board?scope=today\|week\|month` | Top 50 `{rank, nick, points, days}` + `count`; met header `X-Device-Id` ook je eigen rij (`me`) |
| `POST /api/nick` `{deviceId, nick}` | Bijnaam kiezen of wijzigen (409 `taken` met `suggest`) |
| `DELETE /api/me` (header `X-Device-Id`) | Bijnaam en alle antwoorden van dit toestel wissen |

- Punten per dag: Beste 3, Goed 2, Kan beter 1, Fout/Blunder 0. Snelheid telt niet. Week = maandag t/m vandaag, maand = de 1e t/m vandaag.
- Privacy: de telefoon maakt een willekeurige id (`crypto.randomUUID`). De server bewaart alleen `SHA-256(PEPPER + id)`, nooit de id zelf. Geen e-mail, geen account; alleen de bijnaam is zichtbaar.
- Tabellen (worden vanzelf aangemaakt): `Answers` (PK = dag, RK = toestel-hash: keuze, cijfer, punten) en `Players` (PK `p`, RK = toestel-hash: bijnaam; PK `n`, RK = bijnaam in kleine letters: eigenaar, zo is een bijnaam uniek). De standen worden bij het lezen opgeteld (prima voor een kleine schaal).
- Bijnaam: 2-16 tekens, letters/cijfers/spatie/`_`/`-`, kleine scheldwoordenlijst (EN + NL), uniek zonder hoofdlettergevoeligheid.
- Rate limit per toestel-hash (per instance): 30 schrijfacties per uur, 240 leesacties per 10 minuten.
- `api/grades.json` komt uit `src/puzzles/bank.json`: `node api/scripts/build-grades.mjs` (na elke nieuwe puzzelbank), `--check` controleert (draait in de tests en in de workflow).

## Ranglijst spellen (w48)

Dezelfde Function App en hetzelfde storage account dragen ook de ranglijst van gespeelde spellen (`/api/games/*`, code `api/src/lib/games.js`,
nieuwe tabellen `GIds`, `Games`, `GStats`, geen nieuwe app settings). Ontwerp, endpoints, herstelcode, dreigingsmodel, deploy-checklist en
rollback: `docs/games-leaderboard.md`. In de app aan/uit met `GAMES_ON` in `src/leaderboard-config.js`.

## App settings

| naam | waarde |
|---|---|
| `TABLES_CONNECTION` | connection string van het storage account |
| `PEPPER` | lange willekeurige tekst (`openssl rand -hex 32`). Nooit meer wijzigen: anders herkent de server niemand meer |
| `ALLOWED_ORIGIN` | `https://tteulings.github.io` (komma-lijst; `http://localhost:*` mag erbij voor lokaal testen) |

Geen van deze waarden staat in de repo. CORS: op Flex Consumption beantwoordt het platform de preflight (OPTIONS) zelf, zonder de code. Zet daarom ook de platform-CORS op de site: `az functionapp cors add -g $RG -n $APP --allowed-origins https://tteulings.github.io`. De code zet daarnaast `ALLOWED_ORIGIN` op de gewone antwoorden (gecontroleerd dec 2026: preflight en GET werken zo vanuit de browser).

## Eenmalig aanmaken (az CLI)

```bash
az login
RG=katan-lb-rg; LOC=westeurope; ST=katanlb$RANDOM; APP=katan-lb-$RANDOM
az group create -n $RG -l $LOC
az storage account create -n $ST -g $RG -l $LOC --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false
az functionapp create -g $RG -n $APP --storage-account $ST --flexconsumption-location $LOC \
  --runtime node --runtime-version 20 --instance-memory 512 --maximum-instance-count 10
CONN=$(az storage account show-connection-string -n $ST -g $RG --query connectionString -o tsv)
az functionapp config appsettings set -g $RG -n $APP --settings \
  TABLES_CONNECTION="$CONN" PEPPER="$(openssl rand -hex 32)" ALLOWED_ORIGIN="https://tteulings.github.io"
az functionapp show -g $RG -n $APP --query defaultHostName -o tsv   # => het adres voor LB_API
```

(Wil je geen Application Insights: voeg `--disable-app-insights` toe aan `functionapp create`, of zet er een dagelijks plafond op.)

## Deploy via GitHub Actions

Workflow: `.github/workflows/deploy-api.yml`. Draait bij een push naar `main` die `api/**` (of de puzzelbank) raakt, en handmatig. Eerst `npm ci`, de grades-check en de unit tests; de deploy zelf wordt **netjes overgeslagen** zolang variabele en secret ontbreken (de workflow blijft groen).

1. Publish profile toestaan en ophalen:
   ```bash
   az resource update -g $RG --namespace Microsoft.Web --resource-type basicPublishingCredentialsPolicies \
     --parent sites/$APP --name scm --set properties.allow=true
   az functionapp deployment list-publishing-profiles -g $RG -n $APP --xml > profile.xml
   ```
2. GitHub > Settings > Secrets and variables > Actions:
   - **Secret** `AZURE_FUNCTIONAPP_PUBLISH_PROFILE` = de inhoud van `profile.xml` (daarna `profile.xml` wissen).
   - **Variable** `AZURE_FUNCTIONAPP_NAME` = `$APP`.
3. Actions > "Deploy leaderboard API" > Run workflow.

Alternatief zonder publish profile (OIDC): maak een app registration met federated credential voor `repo:tteulings/colonist:ref:refs/heads/main`, geef die de rol *Website Contributor* op de Function App, zet `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` als secrets, voeg `id-token: write` toe aan `permissions` en vervang de deploy-stap door `azure/login@v2` (met die drie ids) gevolgd door `Azure/functions-action@v1` zonder `publish-profile`.

## Aanzetten in de app

1. Controleer: `curl https://<host>/api/board?scope=today` geeft `{"scope":"today",...,"top":[]}`.
2. Zet in `src/leaderboard-config.js`: `export const LB_API = "https://<host>";` (zonder `/` aan het eind), commit en push; GitHub Pages doet de rest.
3. Uitzetten kan altijd weer met `LB_API = ""`.

## Lokaal testen

- `cd api && node --test test/*.test.js` (geen Azure nodig: een in-memory tabel).
- `node tests/serve.mjs . 8931` en dan `node tests/leaderboard2017.js 8931 [SHOTS_DIR]`: een mock-API in hetzelfde proces (dezelfde handlers) op poort 8932; de app gebruikt die via `?lbapi=` (werkt alleen op localhost).
- Met Azure Functions Core Tools: kopieer `api/local.settings.example.json` naar `api/local.settings.json` (staat in `.gitignore`), Azurite starten, `cd api && npm i && func start`, en open de app met `?lbapi=http://localhost:7071`.

## Kosten (schatting)

Bij kleine schaal (tot een paar honderd spelers, < 50.000 requests per maand):

| onderdeel | schatting per maand |
|---|---|
| Function App Flex Consumption | € 0 (valt binnen de gratis maandelijkse hoeveelheid uitvoeringen en GB-s; alleen "always ready" instances kosten vast geld, die zetten we niet aan) |
| Storage account (tabellen + deploy-pakket) | € 0,05 – € 0,50 (een paar MB data, enkele tienduizenden transacties) |
| Application Insights (optioneel) | € 0 – € 2, afhankelijk van logvolume; uitzetten of een dagplafond geeft € 0 |
| **totaal** | **ruwweg minder dan € 1** (schatting, geen offerte; check de Azure Pricing Calculator voor je regio) |
