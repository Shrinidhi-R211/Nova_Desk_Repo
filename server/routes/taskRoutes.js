const express = require("express");
const { createTask, listTasks, getTask, updateTask } = require("../controllers/taskController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const router = express.Router();

router.use(authenticate);

// Everyone can read and update; Employees are limited inside the controller
// (own tasks only, status changes only).
router.get("/", authorize("Admin", "Manager", "Employee"), listTasks);
router.get("/:id", authorize("Admin", "Manager", "Employee"), getTask);
router.patch("/:id", authorize("Admin", "Manager", "Employee"), updateTask);

// Only Admins and Managers create tasks.
router.post("/", authorize("Admin", "Manager"), createTask);

module.exports = router;
