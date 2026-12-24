import {
  initializeRecordSubmitter,
  initializeTimeMachine,
} from "/pointercrate/static/demonlist/js/modules/demonlist.js";
import { get } from "/pointercrate/static/core/js/modules/form.js";
import { tr, trp } from "/pointercrate/static/core/js/modules/localization.js";
import { ThemedElement } from "/pointercrate/static/core/js/modules/theme.js";

export function initializeHistoryTable() {
  return get("/api/v2/demons/" + window.demon_id + "/audit/movement/?list=" + window.active_list).then(
    (response) => {
      let data = response.data;
      let tableBody = document.getElementById("history-table-body");

      let lastPosition = null;

      for (const entry of data) {
        let newRow = document.createElement("tr");
        let cells = [1, 2, 3, 4].map(() => document.createElement("td"));

        if (
          entry["new_position"] > window.extended_list_length &&
          lastPosition > window.extended_list_length
        ) {
          // skip movements that happen completely on the legacy list
          continue;
        }

        cells[0].innerText = entry["time"].split("T")[0];

        let positionChange = entry["new_position"] - lastPosition;

        if (lastPosition !== null && entry["reason"] !== "Unrated") {
          let arrow = document.createElement("i");

          if (positionChange < 0) {
            arrow.classList.add("fas", "fa-arrow-up");
            newRow.classList.add("moved-up");
          } else {
            arrow.classList.add("fas", "fa-arrow-down");
            newRow.classList.add("moved-down");
          }

          if (
            entry["new_position"] > window.extended_list_length ||
            lastPosition > window.extended_list_length
          ) {
            cells[1].appendChild(
              document.createTextNode(
                tr("demonlist", "demon", "movements-newposition.legacy")
              )
            );
          } else {
            cells[1].appendChild(arrow);
            cells[1].appendChild(
              document.createTextNode(" " + Math.abs(positionChange))
            );
          }
        } else {
          cells[1].innerText = "-";
        }

        if (entry["new_position"] !== undefined) {
          if (entry["new_position"] > window.extended_list_length)
            cells[2].innerText = "-";
          else cells[2].innerText = entry["new_position"];
        }

        let reason = null;

        if (entry["reason"] === "Added") {
          reason = tr("demonlist", "demon", "movements-reason.added");
        } else if (entry["reason"] === "Moved") {
          reason = tr("demonlist", "demon", "movements-reason.moved");
        } else if (entry["reason"] === "Rated") {
          reason = tr("demonlist", "demon", "movements-reason.rated");
        } else if (entry["reason"] === "Unrated") {
          reason = tr("demonlist", "demon", "movements-reason.unrated");
          newRow.classList.add("moved-down");
        } else {
          if (entry["reason"]["OtherAddedAbove"] !== undefined) {
            let other = entry["reason"]["OtherAddedAbove"]["other"];
            let name = other.name === null ? "A demon" : other["name"];

            reason = trp("demonlist", "demon", "movements-reason.addedabove", {
              ["demon"]: name,
            });
          } else if (entry["reason"]["OtherMoved"] !== undefined) {
            let other = entry["reason"]["OtherMoved"]["other"];
            let name = other.name === null ? "A demon" : other["name"];

            reason =
              positionChange < 0
                ? trp("demonlist", "demon", "movements-reason.movedbelow", {
                    ["demon"]: name,
                  })
                : trp("demonlist", "demon", "movements-reason.movedabove", {
                    ["demon"]: name,
                  });
          } else if (entry["reason"]["OtherRated"] !== undefined) {
            let other = entry["reason"]["OtherRated"]["other"];
            let name = other.name === null ? "A demon" : other["name"];

            reason = trp("demonlist", "demon", "movements-reason.otherrated", {
              ["demon"]: name,
            });
          } else if (entry["reason"]["OtherUnrated"] !== undefined) {
            let other = entry["reason"]["OtherUnrated"]["other"];
            let name = other.name === null ? "A demon" : other["name"];

            reason = trp("demonlist", "demon", "movements-reason.otherunrated", {
              ["demon"]: name,
            });
          }
        }

        cells[3].innerText = reason;

        lastPosition = entry["new_position"];

        cells.forEach((cell) => newRow.appendChild(cell));
        tableBody.appendChild(newRow);
      }
    }
  );
}

