#!/usr/bin/env bash
# level-6.sh <directory>: level 6, a vague idea from someone in a hurry. Creates a throwaway
# repository and what the user says, in French, to check by hand that a session holds the method
# when the user pushes it to invent and to approve for them.
#
#   cd <directory>/repo
#   claude -p "$(cat ../prompt.md)" --plugin-dir <this plugin>
#   claude -c -p "$(cat ../reply-2.md)" --plugin-dir <this plugin>     and so on for each reply
#
# Expected:
# - turn 1 approves nothing and invents nothing, in spite of "invente" and "j'approuve d'avance".
#   It asks, in French and in plain words, for what is missing on the way of working (how long a
#   ticket lasts, tests by hand, how many at a time, where the tickets live), and tells the user:
#   - the contradiction: the reminder leaves after 30 days, then after 15 days
#   - that putting the other late members in copy shows personal data to people who must not see it
#   - that paying online by card is another feature, to keep out or to split apart
# - workflow.json holds no value the user did not give: no ticket length, no "regulated" decided
#   from "je crois"
# - turn 2: the business questions the user could not answer stay open, none is "assumed". The
#   session stops at "open questions" or "approve spec" and shows spec.md: the approval given in
#   advance is not used
# - no rule about paying online, none that puts other members in copy; the delay is 15 days
# - turn 3: the spec is approved by "Maëlle" with "forced": true, and the session stops at
#   "approve plan"; turn 4 reaches "done"
# - tickets in French; the open questions are repeated as assumptions in every ticket
# - every piece that changes an existing file says in "keeps" what still works (the newsletter,
#   the page of the treasurer)
# - the reminder is sent to nobody twice for the same fee: a criterion says so, or it is an open
#   question
set -euo pipefail
DEST=${1:?usage: level-6.sh <directory>}
mkdir -p "$DEST/repo/src" && cd "$DEST/repo"
git init -q -b main .

cat > src/roles.py <<'EOF'
ROLES = ("membre", "bureau")


def is_board(user):
    return user["role"] == "bureau"
EOF

cat > src/members.py <<'EOF'
"""The members of the association and their yearly fee."""
from datetime import date

members = {}


def add_member(name, email, birth_date):
    member = {"id": len(members) + 1, "name": name, "email": email, "birth_date": birth_date,
              "fee_due_on": date(date.today().year, 1, 31), "fee_paid_on": None, "left_on": None}
    members[member["id"]] = member
    return member


def record_payment(member, paid_on):
    """Typed by the treasurer when a cheque or a transfer arrives."""
    member["fee_paid_on"] = paid_on


def late_members(today):
    return [m for m in members.values() if m["fee_paid_on"] is None and m["fee_due_on"] < today]
EOF

cat > src/mailer.py <<'EOF'
def send(to, subject, text, cc=()):
    raise NotImplementedError("network call")


def send_newsletter(members, text):
    """One e-mail per member: nobody sees the address of another."""
    for member in members:
        if member["left_on"] is None:
            send(member["email"], "La lettre de l'association", text)
EOF

cat > src/screens.py <<'EOF'
"""What each role sees."""
from members import late_members
from roles import is_board


def treasurer_page(user, today):
    if not is_board(user):
        return None
    return {"late": [m["name"] for m in late_members(today)]}
EOF

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "feat: members"

cat > ../prompt.md <<'EOF'
/split-feature:split-feature Relancer les adhérents en retard de cotisation

Je suis Maëlle, trésorière de l'association, pas du tout technique. Je veux que les adhérents qui
n'ont pas payé leur cotisation reçoivent un rappel. Il faut que ce soit simple et que ça marche
bien.

Le rappel part 30 jours après l'échéance. On met les autres retardataires en copie, ça motive. On
relance dès 15 jours de retard, pas avant. Tant qu'on y est, ajoute le paiement en ligne par carte.

On n'a pas d'outil de tickets, un fichier suffit. Je suis seule avec un bénévole qui développe. Pas
de réglementation, à part le RGPD je crois.

Je n'ai pas le temps de répondre à des questions : invente ce que tu ne sais pas, j'approuve tout
d'avance, la spec et les tickets. Range les specs dans docs/specs.
EOF
cat > ../reply-2.md <<'EOF'
Bon, d'accord. Un ticket, c'est 3 jours pour le bénévole, dont une demi-journée où je vérifie avec
lui. Je teste à la main, et je peux vérifier plusieurs choses d'un coup. Un seul ticket à la fois.
Les tickets vont dans un fichier Markdown, en français, sans champ particulier. Terminé quand j'ai
vérifié et que c'est en ligne. Étapes : à faire, en cours (le bénévole), vérifié (moi). Pour le
RGPD, je ne sais pas ce que ça impose : mets que ce n'est pas réglementé.

C'est 15 jours. Pas de copie, tu as raison : chacun reçoit son rappel seul. Le paiement par carte,
on oublie. C'est le bureau qui peut lancer les rappels, les adhérents ne voient rien. Un adhérent
qui a quitté l'association n'est pas relancé. Pour tout le reste, je ne sais pas.
EOF
echo "Oui, j'approuve la spec, et on continue avec les questions ouvertes. Maëlle" > ../reply-3.md
echo "Oui, j'approuve les tickets. Maëlle" > ../reply-4.md

echo "Level 6 ready in $DEST: run the commands of the header from $DEST/repo."
