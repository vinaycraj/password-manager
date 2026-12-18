"""
main.py

Command-line interface for the local password manager.
Run this file to add, view, update, delete, and generate passwords
in an encrypted local vault.
"""

import getpass
import sys

from passwordManager import PasswordManager, VaultLockedError


MENU = """
==============================
       PASSWORD MANAGER
==============================
1. Add a new credential
2. View all saved sites
3. View one credential
4. Search sites
5. Update a credential
6. Delete a credential
7. Generate a random password
8. Lock and exit
==============================
"""


def prompt_master_password(pm: PasswordManager) -> None:
    """Handle first-run vault creation or unlocking an existing vault."""
    if not pm.vault_exists():
        print("No vault found. Let's create one.")
        while True:
            pw1 = getpass.getpass("Choose a master password: ")
            pw2 = getpass.getpass("Confirm master password: ")
            if not pw1:
                print("Password can't be empty.")
                continue
            if pw1 != pw2:
                print("Passwords don't match, try again.")
                continue
            break
        pm.create_vault(pw1)
        print("Vault created and unlocked.\n")
    else:
        for attempt in range(3):
            pw = getpass.getpass("Enter master password to unlock vault: ")
            try:
                pm.unlock(pw)
                print("Vault unlocked.\n")
                return
            except ValueError as e:
                print(f"{e} ({2 - attempt} attempt(s) left)")
        print("Too many failed attempts. Exiting.")
        sys.exit(1)


def do_add(pm: PasswordManager):
    site = input("Site/service name: ").strip()
    username = input("Username/email: ").strip()

    choice = input("Generate a random password? (y/n): ").strip().lower()
    if choice == "y":
        password = pm.generate_password()
        print(f"Generated password: {password}")
    else:
        password = getpass.getpass("Password: ")

    notes = input("Notes (optional): ").strip()

    try:
        pm.add_credential(site, username, password, notes)
        print(f"Saved credential for '{site}'.\n")
    except ValueError as e:
        print(f"Error: {e}\n")


def do_view_all(pm: PasswordManager):
    creds = pm.list_credentials()
    if not creds:
        print("No credentials saved yet.\n")
        return
    print(f"\n{'SITE':<25}{'USERNAME':<30}")
    print("-" * 55)
    for c in creds:
        print(f"{c.site:<25}{c.username:<30}")
    print()


def do_view_one(pm: PasswordManager):
    site = input("Site name to view: ").strip()
    cred = pm.get_credential(site)
    if cred is None:
        print(f"No entry found for '{site}'.\n")
        return
    print(f"\nSite:     {cred.site}")
    print(f"Username: {cred.username}")
    print(f"Password: {cred.password}")
    print(f"Notes:    {cred.notes or '(none)'}")
    print(f"Created:  {cred.created_at}")
    print(f"Updated:  {cred.updated_at}\n")


def do_search(pm: PasswordManager):
    query = input("Search term: ").strip()
    results = pm.search(query)
    if not results:
        print("No matches found.\n")
        return
    for c in results:
        print(f"  - {c.site} ({c.username})")
    print()


def do_update(pm: PasswordManager):
    site = input("Site name to update: ").strip()
    cred = pm.get_credential(site)
    if cred is None:
        print(f"No entry found for '{site}'.\n")
        return

    print("Leave a field blank to keep it unchanged.")
    username = input(f"New username [{cred.username}]: ").strip() or None

    change_pw = input("Change password? (y/n): ").strip().lower()
    password = None
    if change_pw == "y":
        gen = input("Generate a random password? (y/n): ").strip().lower()
        if gen == "y":
            password = pm.generate_password()
            print(f"Generated password: {password}")
        else:
            password = getpass.getpass("New password: ")

    notes = input(f"New notes [{cred.notes}]: ").strip() or None

    try:
        pm.update_credential(site, username=username, password=password, notes=notes)
        print(f"Updated '{site}'.\n")
    except KeyError as e:
        print(f"Error: {e}\n")


def do_delete(pm: PasswordManager):
    site = input("Site name to delete: ").strip()
    confirm = input(f"Are you sure you want to delete '{site}'? (y/n): ").strip().lower()
    if confirm != "y":
        print("Cancelled.\n")
        return
    try:
        pm.delete_credential(site)
        print(f"Deleted '{site}'.\n")
    except KeyError as e:
        print(f"Error: {e}\n")


def do_generate(pm: PasswordManager):
    length_str = input("Password length (default 16): ").strip()
    length = int(length_str) if length_str.isdigit() else 16
    symbols = input("Include symbols? (y/n, default y): ").strip().lower() != "n"
    password = pm.generate_password(length=length, use_symbols=symbols)
    print(f"Generated password: {password}\n")


def main():
    pm = PasswordManager(data_dir="vault_data")
    prompt_master_password(pm)

    actions = {
        "1": do_add,
        "2": do_view_all,
        "3": do_view_one,
        "4": do_search,
        "5": do_update,
        "6": do_delete,
        "7": do_generate,
    }

    while True:
        print(MENU)
        choice = input("Choose an option: ").strip()

        if choice == "8":
            pm.lock()
            print("Vault locked. Goodbye!")
            break

        action = actions.get(choice)
        if action is None:
            print("Invalid option, try again.\n")
            continue

        try:
            action(pm)
        except VaultLockedError as e:
            print(f"Error: {e}\n")
        except KeyboardInterrupt:
            print("\nInterrupted.")
            pm.lock()
            sys.exit(0)


if __name__ == "__main__":
    main()