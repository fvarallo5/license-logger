# Account deletion

Anyone signed in on the phone can delete that account. Apple requires this
(App Review 5.1.1(v)). The phone shows this list first, then calls the
`delete-account` function. The function checks the signed-in person, applies
the database rules, removes the sign-in, and marks the request done.

A second request does not delete the kept rows again.

## What stays

**Student with a school record** (enrolled now, or a former student whose
`students.school_id` was cleared by leaving):

- The roster row stays, including the student's name.
- The enrollment row stays.
- Drives with status `signed` or `voided` and a `school_id` stay.
- The name typed on each of those signatures stays.
- Skills on those drives stay.
- The sign-in is cleared off the roster row and off `created_by` on the kept drives.

**Family member:**

- The student they signed for stays.
- Signatures they already made keep the signer name as text.

**School desk:**

- A person who is the only owner of a school is refused, with the message
  "Transfer or remove your school role on the desk first". Nothing is deleted.
- Any other staff membership on the account is removed. Drives the school
  already has are not deleted by this path.

## What is deleted

**Student with a school record:**

- Drives that are not a signed or voided school record, including their route
  points and skills. That includes unsigned drives that followed the student
  when they left.
- Supervisors on that student who have never signed a drive.
- Family links for that student.
- The link between the account and the roster row.

**Independent student with no school enrollment and no signed or voided
school drive:**

- The student row and everything under it, including signed drives.

**Every account that is allowed to finish:**

- Family links from this account.
- Supervisor rows this account owns that have no signed drives. A supervisor
  who has signed stays, with the account pointer cleared.
- Push tokens on this account.
- The profile row and the sign-in.

## Other records the database already removes

Deleting the sign-in uses the existing foreign keys. Two of those keys cascade:

- A slot template whose instructor is this person is deleted.
- An instructor pay row for this person is deleted.

Signed student drives are not those rows. They stay when the rules above say
they stay. `created_by` and `signer_user_id` on kept rows are cleared by the
deletion, not by editing the signature text.

## Phone

Delete account is under Me. It asks twice and shows the kept and deleted
lines from `request_account_deletion()`. After the function succeeds, the
phone signs out and clears drives stored on that phone. Signing out alone
does not clear them.
