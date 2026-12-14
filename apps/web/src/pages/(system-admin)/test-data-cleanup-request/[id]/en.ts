export const en = {
  pageTitle: "Test data clean-up request",
  detailsHeading: "Request",
  details: {
    status: "Status",
    requestedBy: "Requested by",
    requestedAt: "Requested",
    decidedBy: "Approved or rejected by",
    decidedAt: "Decided"
  },
  criteriaHeading: "Search criteria",
  countsCaption: "Matching records",
  countColumns: {
    dataType: "Data type",
    preview: "When requested",
    live: "Now",
    deleted: "Deleted"
  },
  actionsHeading: "Decide on this request",
  ownRequestText: "You raised this request. Another System Admin must approve it.",
  approveWarning: "Approving runs the clean-up straight away and deletes the records that match now. Deleted data cannot be recovered.",
  approveButton: "Approve and run clean-up",
  rejectButton: "Reject request",
  withdrawButton: "Withdraw request",
  viewCompletionLink: "View what was deleted",
  viewRequestsLink: "View all clean-up requests",
  errorMessages: {
    "self-approval": "You cannot approve a request you raised",
    "not-pending": "This request has already been approved or rejected",
    "counts-increased": "The matching data has changed since this request was raised. Reject it and raise a new request.",
    "completion-not-recorded": "The clean-up ran, but its result could not be saved. The audit log has what was deleted."
  }
};
