# Privacy Notice

**Unstuck** — last updated 28 November 2026

---

## Who is responsible for your data

Unstuck is a student project, built by Farid Pacheco Salum for FIN506 Financial
Technology at Universidad Panamericana. **It is not an operating company and it
is not a financial institution.** There is no commercial address here because
there is no company yet.

In production, this section would name the S.A.P.I. de C.V., its address and a
contact email, as article 16 of the Ley Federal de Protección de Datos
Personales en Posesión de los Particulares (LFPDPPP) requires of the
*responsable*.

## What we collect

- **Your email address**, to identify your account.
- **Your password**, which Supabase stores as a hash. Unstuck never sees it,
  never stores it and cannot recover it.
- **The numbers you type**: number of rental units, total monthly rent, annual
  property tax, vacancy months, repair percentage, cash held today, and each
  month's rent received and amounts already committed.
- **Your month-by-month record** of what you set aside.

We do **not** collect your name, your address, your telephone number, your
CURP, your RFC, your bank details, or the address or name of any property.

## Why we collect it

To compute your maintenance reserve and your monthly investable amount, and to
show you your own history. Nothing else.

We do not sell your data, rent it, or share it with anyone for their own
purposes. We do not use it for advertising and we do not build a profile of you
for any purpose other than the calculation you asked for.

## Where it lives

On Supabase, in a data centre in Oregon, United States.

**Your data leaves Mexico.** Under article 36 of the LFPDPPP this is an
international transfer, and by creating an account you consent to it. Supabase
acts as a processor on Unstuck's behalf, under its own terms, and does not use
your data for its own purposes.

## Who can see it

Only you.

Every row carries your user id, and a Row Level Security policy in the database
restricts every read and every write to the signed-in user. This is enforced by
Postgres, not by the page running in your browser — a check in the browser can
be bypassed by the person using it, a policy in the database cannot.

## How long we keep it

As long as your account exists. Delete your account's data at any time from
inside the app; deleting the account deletes the reserve setup and the whole
month history with it.

## Your rights

Mexican law gives you four rights over your personal data, known together as
**ARCO**: *acceso* (to know what we hold), *rectificación* (to correct it),
*cancelación* (to have it deleted) and *oposición* (to object to a particular
use).

In production, requests go to a named privacy contact who must answer within
the periods article 32 of the LFPDPPP sets. In this student project, you
exercise them yourself: everything we hold about you is visible on your own
screens, you can correct any of it by entering it again, and you can delete all
of it from inside the app.

## Changes to this notice

Any change is published on this page with a new date. If a change affects how
your data is used, you will be asked to accept it the next time you sign in.

## A note on language

In production this notice is published in Spanish, because the LFPDPPP requires
it to be comprehensible to the person whose data it is, and Unstuck's users are
Mexican landlords. This English version exists because the course is taught in
English.
