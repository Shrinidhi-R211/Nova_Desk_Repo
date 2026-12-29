import { useState } from "react";
import { api, fetchAll, useLoad } from "../utils/api";
import { Field, ModalForm, Notice } from "./ui";

const ROLES = ["Employee", "Manager", "Admin", "Customer"];

// Sends an invitation email. Used on the Users page, and on a customer's page,
// which passes `customer` to invite a login for that company.
export default function InviteUser({ inviter, customer, onClose, onInvited }) {
    const isManager = inviter.user_systemRole === "Manager";
    const [form, setForm] = useState({
        firstName: "",
        lastName: "",
        email: "",
        systemRole: customer ? "Customer" : "Employee",
        designation: "",
        department: "",
        customerId: customer?.customer_id || ""
    });
    const isCustomer = form.systemRole === "Customer";

    // The company list is only needed when a customer login is made from the Users page.
    const needsList = isCustomer && !customer;
    const { data: customers, error } = useLoad(`companies ${needsList}`, async () =>
        needsList ? fetchAll("/customers", "customers") : []
    );

    const setField = (e) => setForm({ ...form, [e.target.name]: e.target.value });

    const handleSave = async () => {
        const { designation, department, customerId, ...person } = form;
        // The server refuses a company for staff, so send only what fits the role.
        const body = isCustomer ? { ...person, customerId } : { ...person, designation, department };
        const data = await api("/users/invitations", { method: "POST", body });
        onInvited(data);
    };

    return (
        <ModalForm title={customer ? `Invite a login for ${customer.customer_companyName}` : "Invite a person"} saveText="Send invitation" onSave={handleSave} onClose={onClose}>
            <div className="nd-form__grid">
                <Field label="First name">
                    <input className="nd-input" name="firstName" value={form.firstName} onChange={setField} maxLength={60} required />
                </Field>
                <Field label="Last name">
                    <input className="nd-input" name="lastName" value={form.lastName} onChange={setField} maxLength={60} required />
                </Field>
                <Field label="Email" hint="The activation link goes here and works for 24 hours." wide>
                    <input className="nd-input" type="email" name="email" value={form.email} onChange={setField} maxLength={254} required />
                </Field>

                {!customer && (
                    <Field label="Role" hint={isManager ? "Managers can invite Employees only." : undefined} wide={isCustomer}>
                        <select className="nd-input" name="systemRole" value={form.systemRole} onChange={setField} disabled={isManager}>
                            {ROLES.map((role) => <option key={role}>{role}</option>)}
                        </select>
                    </Field>
                )}

                {needsList && (
                    <Field label="Company" hint="Decides which documents this person can see." wide>
                        <select className="nd-input" name="customerId" value={form.customerId} onChange={setField} required>
                            <option value="">Choose a company</option>
                            {customers?.map(({ customer_id, customer_companyName }) => (
                                <option key={customer_id} value={customer_id}>{customer_companyName}</option>
                            ))}
                        </select>
                    </Field>
                )}

                {!isCustomer && (
                    <>
                        <Field label="Job title">
                            <input className="nd-input" name="designation" value={form.designation} onChange={setField} maxLength={100} required />
                        </Field>
                        <Field label="Department (optional)">
                            <input className="nd-input" name="department" value={form.department} onChange={setField} maxLength={100} />
                        </Field>
                    </>
                )}
            </div>
            <Notice type="error">{error}</Notice>
        </ModalForm>
    );
}
