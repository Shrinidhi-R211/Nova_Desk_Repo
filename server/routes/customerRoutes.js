const express = require("express");
const {
    createCustomer,
    listCustomers,
    getCustomer,
    updateCustomer,
    updateCustomerTeam,
    getMyTeam
} = require("../controllers/customerController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const router = express.Router();

// Every customer route needs a signed-in user.
router.use(authenticate);

// A customer login sees only the people who work with its own company.
// This must stay above "/:id", or Express would read "my-team" as a customer id.
router.get("/my-team", authorize("Customer"), getMyTeam);

// All staff can read; Employees are limited to their own customers inside the controller.
router.get("/", authorize("Admin", "Manager", "Employee"), listCustomers);
router.get("/:id", authorize("Admin", "Manager", "Employee"), getCustomer);

// Only Admins and Managers can create or change customers.
router.post("/", authorize("Admin", "Manager"), createCustomer);
router.patch("/:id", authorize("Admin", "Manager"), updateCustomer);

// Only Admins decide who works with a customer.
router.put("/:id/team", authorize("Admin"), updateCustomerTeam);

module.exports = router;
