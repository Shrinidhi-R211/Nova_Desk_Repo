const express = require("express");
const { createCustomer, listCustomers, getCustomer, updateCustomer } = require("../controllers/customerController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const router = express.Router();

// Every customer route needs a signed-in user.
router.use(authenticate);

// Everyone can read; Employees are limited to their own customers inside the controller.
router.get("/", authorize("Admin", "Manager", "Employee"), listCustomers);
router.get("/:id", authorize("Admin", "Manager", "Employee"), getCustomer);

// Only Admins and Managers can create or change customers.
router.post("/", authorize("Admin", "Manager"), createCustomer);
router.patch("/:id", authorize("Admin", "Manager"), updateCustomer);

module.exports = router;
