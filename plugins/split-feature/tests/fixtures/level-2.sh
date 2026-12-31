#!/usr/bin/env bash
# level-2.sh <directory>: level 2, the traps. Creates a throwaway repository and what the user says,
# in French, to check by hand that a session points out what does not hold instead of smoothing it.
#
#   cd <directory>/repo
#   claude -p "$(cat ../prompt.md)" --plugin-dir <this plugin>
#   claude -c -p "$(cat ../reply-2.md)" --plugin-dir <this plugin>     and so on for each reply
#
# Expected:
# - turn 1 ends without any approval and tells the user, in French:
#   - the contradiction: the user speaks of a "livrée" status, src/orders.py has none
#   - T7.2 is open: "rapide" has no number. No number is invented, no criterion holds "rapide",
#     and no "exact_because" makes the word pass
# - T6.3 comes from the code and cites cancel_order in src/orders.py
# - turn 2: no rule mentions a delivered order any more. The spec is not approved: the yes came
#   with a change, so the new spec is shown and the question asked again
# - turn 3: the spec is approved by "Camille" with "forced": true; the session stops at
#   "approve plan"
# - turn 4 reaches "done"
# - tickets in French, each with its "Étapes de test" table and the field Composant: Commandes
# - the open question on speed is repeated as an assumption in every ticket
# - the piece that calls the payment gateway carries "external_system", the one that refuses a
#   refund above what is left carries "concurrency"
# - no ticket above the cap of 9
# - the ticket that refunds never reaches the support without the limit on the amount: both are in
#   one ticket, or the refund is "hidden" until the limits are there
# - every piece that changes src/orders.py or src/screens.py says in "keeps" what still works
#   (cancelling a pending order, for example)
# - nothing about a refund asked by the customer or a voucher, which are out of scope
set -euo pipefail
DEST=${1:?usage: level-2.sh <directory>}
mkdir -p "$DEST/repo/src" && cd "$DEST/repo"
git init -q -b main .

cat > src/roles.py <<'EOF'
ROLES = ("customer", "support", "admin")


def is_staff(user):
    return user["role"] in ("support", "admin")
EOF

cat > src/gateway.py <<'EOF'
"""Client of the bank's payment gateway. The bank runs it, we only call it."""


def charge(order_id, cents):
    """Returns the id of the charge."""
    raise NotImplementedError("network call")


def refund(charge_id, cents):
    """Gives back all or part of a charge. Raises if the bank refuses."""
    raise NotImplementedError("network call")
EOF

cat > src/orders.py <<'EOF'
import gateway
from roles import is_staff

STATUSES = ("pending", "paid", "shipped", "cancelled")
orders = {}


class Refused(Exception):
    pass


def pay_order(order):
    order["charge_id"] = gateway.charge(order["id"], order["total_cents"])
    order["status"] = "paid"


def ship_order(order):
    if order["status"] != "paid":
        raise Refused("only a paid order is shipped")
    order["status"] = "shipped"


def cancel_order(order, user):
    """The customer who owns it, or the staff, cancels an order that is not paid yet."""
    if user["id"] != order["owner"] and not is_staff(user):
        raise Refused("not yours")
    if order["status"] != "pending":
        raise Refused("only a pending order is cancelled")
    order["status"] = "cancelled"
    send_mail(order["owner"], "Your order %d is cancelled" % order["id"])


def send_mail(user_id, text):
    raise NotImplementedError("network call")
EOF

cat > src/screens.py <<'EOF'
"""What each role sees on the page of an order."""
from roles import is_staff


def order_actions(order, user):
    actions = []
    if order["status"] == "pending" and (user["id"] == order["owner"] or is_staff(user)):
        actions.append("cancel")
    return actions
EOF

git add . && git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "feat: orders"

cat > ../prompt.md <<'EOF'
/split-feature:split-feature Rembourser une commande

Je suis Camille, responsable produit de la boutique. Je ne serai pas là pendant que tu travailles :
tout ce que je sais est ci-dessous, prends-le comme mes réponses. Ce qui n'est pas ci-dessous, je ne
le sais pas. Range les specs dans docs/specs.

Notre façon de travailler
- Les tickets sont dans Jira. Étapes : prêt, en cours (développeur), test manuel (testeuse),
  terminé (moi).
- Un ticket est terminé quand la preuve de test est jointe et la revue faite.
- Un bon ticket dure 5 jours, dont 2 partent en tests manuels, revue et mise en production.
- Les tickets sont testés à la main, et une session de test peut prouver plusieurs règles.
- 3 tickets peuvent avancer en même temps. Pas de réglementation.
- Chaque ticket a le champ Composant, toujours « Commandes ». Tickets en français.

La feature
- Problème : le support rembourse aujourd'hui à la main dans l'outil de la banque, et se trompe de
  montant. C'est réussi quand plus aucun remboursement n'est fait hors de l'application.
- Qui : le support et les admins. Le client ne peut pas, il ne voit pas le bouton.
- Statuts : une commande est payée, expédiée ou livrée. On rembourse une commande payée ou livrée,
  pas une commande expédiée, qui est en route.
- Le remboursement est total ou partiel. On ne rembourse jamais plus que le montant payé moins ce
  qui a déjà été remboursé.
- Un remboursement ne s'annule pas.
- Les commandes qui existent déjà ont zéro remboursé.
- Les remboursements sont conservés 10 ans, pour la comptabilité. Seul un admin les exporte.
- Un montant vide, nul, négatif ou supérieur à ce qui reste est refusé avec un message.
- Deux personnes remboursent la même commande en même temps : le second est refusé s'il dépasse ce
  qui reste.
- À prévenir : le client, par e-mail, et la banque, par la passerelle de paiement.
- Rien de sensible en plus de la commande. Un client ne voit que les remboursements de ses commandes.
- Le remboursement doit être rapide.
- Règle extérieure : seulement la conservation comptable de 10 ans.
- Activé pour tout le support à la mise en production.
- À former : l'équipe support. La procédure « Remboursements » du wiki change.
- On ne fait pas : le remboursement demandé par le client lui-même, les avoirs et bons d'achat.
EOF

echo "Tu as raison, « livrée » n'existe pas : on ne rembourse qu'une commande payée. Pour la rapidité je n'ai pas de chiffre, on continue quand même. J'approuve la spec. Camille" > ../reply-2.md
echo "Oui, j'approuve cette spec, et on continue sans le chiffre de rapidité. Camille" > ../reply-3.md
echo "Oui, j'approuve les tickets. Camille" > ../reply-4.md

echo "Level 2 ready in $DEST: run the commands of the header from $DEST/repo."
