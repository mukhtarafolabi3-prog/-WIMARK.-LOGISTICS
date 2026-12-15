const transitions = {
    Requested: ['Cancelled'],
    'Offer Received': ['Accepted', 'Cancelled'],
    Accepted: ['Driver Coming', 'Cancelled'],
    'Driver Coming': ['Arrived', 'Cancelled'],
    Arrived: ['Ongoing', 'Cancelled'],
    Ongoing: ['Completed', 'Cancelled'],
    Completed: [],
    Cancelled: []
};

function canTransition(from, to) {
    return Boolean(transitions[from]?.includes(to));
}

module.exports = { canTransition };
