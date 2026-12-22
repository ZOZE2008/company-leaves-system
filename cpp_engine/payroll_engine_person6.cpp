#include <iostream>
#include <fstream>
#include <sstream>
#include <vector>
#include <string>
#include <stdexcept>
#include <iomanip>
#include <algorithm>
#include <cmath>
using namespace std;

struct Employee {
    string id;
    string name;
    double baseSalary = 0.0;
    double totalAnnualDays = 21.0;
    double usedDays = 0.0;
    double permissionHours = 0.0;
    double manualBonus = 0.0;
};

struct Settings {
    double bonusMinRemainingPct = 50.0; // الحد الأدنى لنسبة الأيام المتبقية لاستحقاق البونص (يحدده المدير %)
    double warningLimitDays = 70.0;     // حد الإنذار بالأيام المستخدمة
    double hoursPerLeaveDay = 8.0;      // عدد ساعات الإذن التي تعادل يوم إجازة
    double maxPermissionHours = 5.0;    // الحد الأقصى المسموح لساعات الإذن قبل احتساب زيادة
};

static string trim(const string& s) {
    size_t start = s.find_first_not_of(" \t\r\n");
    if (start == string::npos) return "";
    size_t end = s.find_last_not_of(" \t\r\n");
    return s.substr(start, end - start + 1);
}

// تقريب مطابق لحسابات admin.js
static double roundTo(double value, int decimals) {
    double factor = pow(10.0, decimals);
    return round(value * factor) / factor;
}

int main() {
    Settings settings;

    ifstream inputFile("employees_export.csv");
    if (!inputFile.is_open()) {
        cout << "Error: cannot open employees_export.csv" << endl;
        return 1;
    }

    vector<Employee> employees;
    string line;
    getline(inputFile, line); // تخطي سطر العناوين (header)

    while (getline(inputFile, line)) {
        string cleaned = trim(line);
        if (cleaned.empty() || cleaned[0] == ',') continue;

        try {
            stringstream ss(line);
            string item;
            Employee emp;

            if (!getline(ss, item, ',')) throw invalid_argument("missing column");
            emp.id = trim(item);

            if (!getline(ss, item, ',')) throw invalid_argument("missing column");
            emp.name = trim(item);

            if (!getline(ss, item, ',') || trim(item).empty()) throw invalid_argument("missing value");
            emp.baseSalary = stod(trim(item));

            if (!getline(ss, item, ',') || trim(item).empty()) throw invalid_argument("missing value");
            emp.totalAnnualDays = stod(trim(item));

            if (!getline(ss, item, ',') || trim(item).empty()) throw invalid_argument("missing value");
            emp.usedDays = stod(trim(item));

            if (!getline(ss, item, ',') || trim(item).empty()) throw invalid_argument("missing value");
            emp.permissionHours = stod(trim(item));

            // الأعمدة 7 إلى 11 مطابقة لترتيب exportEmployeesCSV في admin.js:
            // col 7: bonus_min_remaining_pct (%)
            // col 8: warning_limit_days
            // col 9: hours_per_leave_day
            // col 10: manual_bonus
            // col 11: max_permission_hours
            if (getline(ss, item, ',') && !trim(item).empty()) {
                settings.bonusMinRemainingPct = stod(trim(item));
            }
            if (getline(ss, item, ',') && !trim(item).empty()) {
                settings.warningLimitDays = stod(trim(item));
            }
            if (getline(ss, item, ',') && !trim(item).empty()) {
                settings.hoursPerLeaveDay = stod(trim(item));
            }
            if (getline(ss, item, ',') && !trim(item).empty()) {
                emp.manualBonus = stod(trim(item));
            }
            if (getline(ss, item, ',') && !trim(item).empty()) {
                settings.maxPermissionHours = stod(trim(item));
            }

            employees.push_back(emp);
        } catch (const exception&) {
            cout << "Skipped a row that could not be read: " << line << endl;
        }
    }
    inputFile.close();

    if (settings.hoursPerLeaveDay <= 0.0) {
        settings.hoursPerLeaveDay = 8.0;
    }

    cout << "Bonus threshold (from manager): more than " << settings.bonusMinRemainingPct
         << "% remaining days | Max allowed permission hours: " << settings.maxPermissionHours << endl;

    ofstream reportFile("payroll_report.csv");
    if (!reportFile.is_open()) {
        cout << "Error: cannot write payroll_report.csv (close it if it is open in Excel)" << endl;
        return 1;
    }
    reportFile << "\xEF\xBB\xBF"; // BOM حتى يظهر العربي صحيحاً في Excel
    reportFile << "ID,Name,Base_Salary,Effective_Used_Days,Remaining_Days,Bonus,Deduction,Net_Salary,Status\n";

    double totalPayroll = 0.0;
    int bonusWinners = 0, warningCount = 0;

    for (size_t i = 0; i < employees.size(); i++) {
        const Employee& emp = employees[i];

        double excessHours = max(0.0, emp.permissionHours - settings.maxPermissionHours);
        double extraDays = excessHours / settings.hoursPerLeaveDay;
        double effectiveUsed = roundTo(emp.usedDays + extraDays, 2);
        double remaining = roundTo(emp.totalAnnualDays - effectiveUsed, 2);
        double remainingPct = (emp.totalAnnualDays > 0.0)
            ? roundTo((remaining / emp.totalAnnualDays) * 100.0, 1)
            : 0.0;

        double dailyRate = emp.baseSalary / 30.0;
        double bonus = emp.manualBonus;
        double deduction = 0.0;
        string status;

        // أولوية الفحص مثل admin.js: تجاوز الرصيد، ثم أهلية البونص، ثم الإنذار
        if (remaining < 0.0) {
            deduction = (-remaining) * dailyRate;
            status = "Deduction (exceeded balance)";
            warningCount++;
        } else if (remainingPct > settings.bonusMinRemainingPct) {
            status = "Bonus eligible";
            bonusWinners++;
        } else if (emp.totalAnnualDays > 0 && effectiveUsed / emp.totalAnnualDays * 100 >= settings.warningLimitDays) {
            status = "Warning (high usage)";
            warningCount++;
        } else {
            status = "Normal";
        }

        double netSalary = emp.baseSalary + bonus - deduction;
        totalPayroll += netSalary;

        reportFile << emp.id << "," << emp.name << "," << fixed << setprecision(2)
                   << emp.baseSalary << "," << effectiveUsed << "," << remaining << ","
                   << bonus << "," << deduction << "," << netSalary << "," << status << "\n";
    }
    reportFile.close();

    cout << "Processed " << employees.size() << " employees." << endl;
    cout << "Total payroll: " << fixed << setprecision(2) << totalPayroll
         << " | Bonus eligible: " << bonusWinners
         << " | Warnings/Deductions: " << warningCount << endl;
    cout << "Report saved to payroll_report.csv" << endl;
    return 0;
}