/* Service Pulse — agent activity rules.
   UMD: CommonJS for tests, window.AgentActivity in the browser. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AgentActivity = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var NOT_RECORDED = 'Not recorded';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function isBlank(value) {
    return value === null || value === undefined || String(value).trim() === '';
  }

  function displayDate(value) {
    if (isBlank(value)) return NOT_RECORDED;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return String(value.getDate()).padStart(2, '0') + '/' + String(value.getMonth() + 1).padStart(2, '0') + '/' +
        String(value.getFullYear()).slice(-2) + ' ' + String(value.getHours()).padStart(2, '0') + ':' +
        String(value.getMinutes()).padStart(2, '0');
    }
    return String(value).trim();
  }

  function parseStamp(value) {
    if (isBlank(value)) return NaN;
    if (value instanceof Date) return value.getTime();
    var text = String(value).trim();
    var iso = Date.parse(text);
    if (!Number.isNaN(iso)) return iso;
    var match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (!match) return NaN;
    var year = Number(match[3]);
    if (year < 100) year += 2000;
    return Date.UTC(year, Number(match[2]) - 1, Number(match[1]), Number(match[4] || 0), Number(match[5] || 0));
  }

  function weekKeyForStamp(value) {
    var stamp = parseStamp(value);
    if (!Number.isFinite(stamp)) return '';
    var date = new Date(stamp);
    var sunday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - date.getUTCDay()));
    return sunday.toISOString().slice(0, 10);
  }

  function weekLabelFromKey(keyValue) {
    var parts = String(keyValue || '').split('-').map(Number);
    if (parts.length !== 3) return '';
    var start = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    var end = new Date(start.getTime() + 6 * 86400000);
    var startMonth = MONTHS[start.getUTCMonth()];
    var endMonth = MONTHS[end.getUTCMonth()];
    if (start.getUTCMonth() === end.getUTCMonth()) {
      return start.getUTCDate() + '–' + end.getUTCDate() + ' ' + endMonth + ' ' + end.getUTCFullYear();
    }
    return start.getUTCDate() + ' ' + startMonth + ' – ' + end.getUTCDate() + ' ' + endMonth + ' ' + end.getUTCFullYear();
  }

  function key(value) {
    return String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  }

  function buildAgentRows(agents, logs) {
    var agentList = Array.isArray(agents) ? agents : [];
    var logList = Array.isArray(logs) ? logs : [];
    var byUser = new Map();
    var used = new Set();

    agentList.forEach(function (agent) {
      var id = key(agent.user);
      if (!id || byUser.has(id)) return;
      byUser.set(id, {
        user: String(agent.user == null ? '' : agent.user).trim(),
        name: String(agent.name == null ? '' : agent.name).trim() || NOT_RECORDED,
        channel: String(agent.channel == null ? '' : agent.channel).trim() || NOT_RECORDED,
        country: String(agent.country == null ? '' : agent.country).trim() || NOT_RECORDED,
        supervisor: String(agent.supervisor == null ? '' : agent.supervisor).trim() || NOT_RECORDED,
        logs: []
      });
    });

    var unmatched = [];
    logList.forEach(function (log, index) {
      var id = key(log.user);
      if (!id) return;
      var ticketValue = isBlank(log.ticket) ? '' : String(log.ticket).trim();
      var entry = {
        ticket: ticketValue || NOT_RECORDED,
        /* Rows without a ticket number are each their own ticket; rows sharing
           a number represent one ticket reported more than once. */
        ticketKey: ticketValue ? 'T:' + key(ticketValue) : 'R:' + index,
        start: displayDate(log.start),
        end: displayDate(log.end),
        error: isBlank(log.error) ? '' : String(log.error).trim(),
        hasEnd: !isBlank(log.end),
        hasStart: !isBlank(log.start),
        hasTicket: !isBlank(log.ticket)
      };
      entry.result = entry.hasEnd ? 'Resolved' : 'Open';
      var weekKeyValue = weekKeyForStamp(log.start);
      entry.weekKey = weekKeyValue;
      entry.weekLabel = weekKeyValue ? weekLabelFromKey(weekKeyValue) : NOT_RECORDED;
      var agent = byUser.get(id);
      if (!agent) {
        unmatched.push(Object.assign({ user: String(log.user).trim(), channel: '' }, entry));
        return;
      }
      used.add(id);
      entry.channel = agent.channel;
      agent.logs.push(entry);
    });

    var rows = Array.from(byUser.values()).map(function (agent) {
      var openCount = openTicketKeys(agent.logs, 'all').length;
      var stamps = agent.logs.map(function (log) { return Math.max(parseStamp(log.start), parseStamp(log.end)); })
        .filter(function (stamp) { return Number.isFinite(stamp); });
      var lastAt = stamps.length ? Math.max.apply(null, stamps) : NaN;
      var lastDisplay = NOT_RECORDED;
      if (Number.isFinite(lastAt)) {
        agent.logs.forEach(function (log) {
          [log.start, log.end].forEach(function (value) {
            if (Number.isFinite(parseStamp(value)) && parseStamp(value) === lastAt) lastDisplay = displayDate(value);
          });
        });
      }
      return {
        user: agent.user,
        name: agent.name,
        channel: agent.channel,
        country: agent.country,
        supervisor: agent.supervisor,
        tickets: agent.logs,
        ticketCount: agent.logs.length,
        openCount: openCount,
        resolvedCount: agent.logs.length - openCount,
        status: openCount > 0 ? 'Non-active' : 'Active',
        lastActivity: lastDisplay,
        lastActivityAt: lastAt
      };
    });

    return { rows: rows, unmatched: unmatched };
  }

  /* One ticket number is one ticket even when it appears on several rows.
     It is open when at least one of those rows has no end value. */
  function openTicketKeys(tickets, weekKeyValue) {
    var grouped = new Map();
    (Array.isArray(tickets) ? tickets : []).forEach(function (ticket) {
      if (weekKeyValue && weekKeyValue !== 'all' && ticket.weekKey !== weekKeyValue) return;
      if (!ticket.ticketKey) return;
      var existing = grouped.get(ticket.ticketKey);
      if (existing === undefined || !ticket.hasEnd) grouped.set(ticket.ticketKey, !ticket.hasEnd);
    });
    var open = [];
    grouped.forEach(function (isOpen, ticketKey) { if (isOpen) open.push(ticketKey); });
    return open;
  }

  function ticketsForWeek(row, weekKeyValue) {
    var tickets = (row && row.tickets) || [];
    if (!weekKeyValue || weekKeyValue === 'all') return tickets;
    return tickets.filter(function (ticket) { return ticket.weekKey === weekKeyValue; });
  }

  function countTickets(row, weekKeyValue) {
    return ticketsForWeek(row, weekKeyValue).length;
  }

  function countOpenTickets(row, weekKeyValue) {
    return openTicketKeys((row && row.tickets) || [], weekKeyValue).length;
  }

  function ticketWeeks(rows) {
    var weeks = new Map();
    (Array.isArray(rows) ? rows : []).forEach(function (row) {
      (row.tickets || []).forEach(function (ticket) {
        if (!ticket.weekKey) return;
        var entry = weeks.get(ticket.weekKey) || { key: ticket.weekKey, label: ticket.weekLabel, count: 0 };
        entry.count += 1;
        weeks.set(ticket.weekKey, entry);
      });
    });
    return Array.from(weeks.values()).sort(function (a, b) { return a.key.localeCompare(b.key); });
  }

  function channelSummary(rows, weekKeyValue) {
    var channels = new Map();
    (Array.isArray(rows) ? rows : []).forEach(function (row) {
      var name = row.channel;
      var entry = channels.get(name) || { channel: name, total: 0, active: 0, nonActive: 0, tickets: [] };
      entry.total += 1;
      if (row.status === 'Non-active') entry.nonActive += 1;
      else entry.active += 1;
      entry.tickets = entry.tickets.concat((row.tickets || []).map(function (ticket) {
        return Object.assign({ channel: row.channel }, ticket);
      }));
      channels.set(name, entry);
    });
    return Array.from(channels.values()).map(function (entry) {
      return {
        channel: entry.channel,
        total: entry.total,
        active: entry.active,
        nonActive: entry.nonActive,
        openTickets: openTicketKeys(entry.tickets, weekKeyValue).length,
        weekTickets: entry.tickets.filter(function (ticket) {
          return !weekKeyValue || weekKeyValue === 'all' || ticket.weekKey === weekKeyValue;
        }).length
      };
    }).sort(function (a, b) { return a.channel.localeCompare(b.channel); });
  }

  function agentKpis(rows) {
    var list = Array.isArray(rows) ? rows : [];
    var nonActive = list.filter(function (row) { return row.status === 'Non-active'; }).length;
    return {
      total: list.length,
      active: list.length - nonActive,
      nonActive: nonActive,
      openTickets: openTicketKeys(list.reduce(function (all, row) { return all.concat((row.tickets) || []); }, []), 'all').length
    };
  }

  var SORT_VALUES = {
    name: function (row) { return key(row.name); },
    user: function (row) { return key(row.user); },
    channel: function (row) { return key(row.channel); },
    country: function (row) { return key(row.country); },
    supervisor: function (row) { return key(row.supervisor); },
    tickets: function (row) { return Number(row.ticketCount) || 0; },
    open: function (row) { return Number(row.openCount) || 0; },
    status: function (row) { return row.status === 'Non-active' ? 1 : 0; },
    lastActivity: function (row) { return Number.isFinite(row.lastActivityAt) ? row.lastActivityAt : -Infinity; }
  };

  function matchesSearch(row, term) {
    if (!term) return true;
    var haystack = [row.name, row.user, row.channel, row.country, row.supervisor, row.status];
    (row.tickets || []).forEach(function (log) { haystack.push(log.ticket, log.start, log.end, log.error, log.result); });
    return haystack.some(function (value) { return key(value).indexOf(term) !== -1; });
  }

  function filterAgents(rows, options) {
    var opts = options || {};
    var term = key(opts.search);
    var status = opts.status || 'all';
    var channel = opts.channel && opts.channel !== 'all' ? key(opts.channel) : '';
    var filtered = (Array.isArray(rows) ? rows : []).filter(function (row) {
      if (status !== 'all' && row.status !== status) return false;
      if (channel && key(row.channel) !== channel) return false;
      return matchesSearch(row, term);
    });
    var sortKey = SORT_VALUES[opts.sortBy] ? opts.sortBy : 'name';
    var direction = opts.sortDir === 'desc' ? -1 : 1;
    var valueOf = SORT_VALUES[sortKey];
    return filtered.slice().sort(function (a, b) {
      var av = valueOf(a);
      var bv = valueOf(b);
      if (av < bv) return -1 * direction;
      if (av > bv) return 1 * direction;
      return key(a.user).localeCompare(key(b.user));
    });
  }

  return {
    NOT_RECORDED: NOT_RECORDED,
    isBlank: isBlank,
    displayDate: displayDate,
    weekKeyForStamp: weekKeyForStamp,
    weekLabelFromKey: weekLabelFromKey,
    buildAgentRows: buildAgentRows,
    agentKpis: agentKpis,
    ticketsForWeek: ticketsForWeek,
    countTickets: countTickets,
    countOpenTickets: countOpenTickets,
    openTicketKeys: openTicketKeys,
    ticketWeeks: ticketWeeks,
    channelSummary: channelSummary,
    filterAgents: filterAgents
  };
});
