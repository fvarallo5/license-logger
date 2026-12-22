/// Teen GDL / road-test eligibility compiled Oct 17, 2026 from the
/// drivers_license_requirements_by_state spreadsheet (official DMV pages + IIHS).
/// Rules change — confirm with the state DMV before applying.
class StateRequirement {
  const StateRequirement({
    required this.name,
    required this.abbr,
    required this.practiceHours,
    required this.nightHours,
    required this.holdDays,
    required this.permitAgeMonths,
    required this.driverEdRequired,
    required this.practiceLabel,
    required this.nightLabel,
    required this.driverEd,
    required this.permitHold,
    required this.adultNotes,
    required this.writtenTest,
    required this.documents,
    required this.source,
  });

  final String name;
  final String abbr;
  final int practiceHours;
  final int nightHours;
  final int holdDays;
  final int permitAgeMonths;
  final bool driverEdRequired;
  final String practiceLabel;
  final String nightLabel;
  final String driverEd;
  final String permitHold;
  final String adultNotes;
  final String writtenTest;
  final String documents;
  final String source;

  String get permitAgeLabel {
    final y = permitAgeMonths ~/ 12;
    final m = permitAgeMonths % 12;
    if (m == 0) return '$y';
    return '${y}y ${m}m';
  }

  static StateRequirement? byName(String name) {
    final key = name.trim().toLowerCase();
    for (final s in all) {
      if (s.name.toLowerCase() == key || s.abbr.toLowerCase() == key) return s;
    }
    return null;
  }

  static const List<StateRequirement> all = [
    StateRequirement(
      name: 'Alabama',
      abbr: 'AL',
      practiceHours: 50,
      nightHours: 0,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50 (waived if approved driver ed completed)',
      nightLabel: 'Not specified',
      driverEd: 'Optional; completion substitutes for the 50-hour log',
      permitHold: '6 months (Stage I, minors); permit age 15',
      adultNotes: '18+ can go straight to Stage III after road test',
      writtenTest:
          'Required for learner license; 30 questions, 24 correct (80%) [count/score from third-party; ALEA manual confirms test]',
      documents:
          'Certified US birth certificate, SS card, school enrollment form DL-1/93 or graduation proof (under 19), 2 proofs of residence; parent/instructor 50-hour verification form for Stage II',
      source:
          'https://www.alea.gov/dps/driver-license/license-and-id-cards/graduated-driver-license',
    ),
    StateRequirement(
      name: 'Alaska',
      abbr: 'AK',
      practiceHours: 40,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 168,
      driverEdRequired: false,
      practiceLabel: '40',
      nightLabel: '10 (night or inclement weather)',
      driverEd: 'Not required',
      permitHold: '6 months; permit age 14',
      adultNotes: 'Parental consent/GDL apply under 18',
      writtenTest: 'Required for permit; 20 questions, 16 correct (80%)',
      documents:
          'Form D1 application, parental consent Form 433 (under 18), primary ID/lawful presence doc, proof of residence, SSN (verified with SSA)',
      source: 'https://dmv.alaska.gov/credential-services/instruction-permit/',
    ),
    StateRequirement(
      name: 'Arizona',
      abbr: 'AZ',
      practiceHours: 30,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 186,
      driverEdRequired: false,
      practiceLabel: '30 (or completion of MVD-approved driver ed)',
      nightLabel: '10',
      driverEd: 'Optional; substitutes for the 30-hour certification',
      permitHold: '6 months or until 18; permit age 15y6m',
      adultNotes: '18+ not subject to 6-month hold',
      writtenTest:
          'Required for permit; 30 multiple-choice questions, 80% to pass (can be taken at home)',
      documents:
          'Application, original ID/legal presence docs, SSN, AZ residence; parent/guardian signature (or notarized application); parent certification of practice hours or driver ed completion',
      source:
          'https://azdot.gov/mvd/services/driver-services/teen-drivers/permit-and-license-requirements',
    ),
    StateRequirement(
      name: 'Arkansas',
      abbr: 'AR',
      practiceHours: 0,
      nightHours: 0,
      holdDays: 180,
      permitAgeMonths: 168,
      driverEdRequired: false,
      practiceLabel: 'None',
      nightLabel: 'None',
      driverEd: 'Not required',
      permitHold:
          '6 months (combined permit/learner\'s license); permit age 14',
      adultNotes: 'Over-18 applicants use the adult document checklist',
      writtenTest:
          'Required for instruction permit; 25 questions, 20 correct (80%) [count from third-party]',
      documents:
          'Under 18: original/certified birth certificate, accepted secondary ID, parent/guardian signature or notarized ASP-33; 18+: two primary docs or one primary + one secondary; SSN',
      source:
          'https://dps.arkansas.gov/law-enforcement/arkansas-state-police/services-programs/driver-examination/',
    ),
    StateRequirement(
      name: 'California',
      abbr: 'CA',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 186,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Required under 18: driver education (classroom) + driver training (behind-the-wheel with instructor)',
      permitHold: '6 months; permit age 15y6m',
      adultNotes:
          'Under-18s without driver ed can get permit at 17y6m but must wait until 18 to road test; 18+ exempt from GDL',
      writtenTest:
          'Required for permit; under 18: 46 questions, 38 correct (~83%)',
      documents:
          'Online DL application, identity doc, SSN, 2 CA residency docs (REAL ID), parent/guardian signature, driver ed/training completion certificates',
      source:
          'https://www.dmv.ca.gov/portal/driver-licenses-identification-cards/instruction-permits/',
    ),
    StateRequirement(
      name: 'Colorado',
      abbr: 'CO',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 360,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel:
          '50 (DR 2324 log); +6 hrs with a driving instructor if licensing before 16y6m (12 extra supervised hrs if no school within 30 mi)',
      nightLabel: '10',
      driverEd:
          '30-hour driver ed for permit at 15 (shorter driver-awareness path at 15y6m)',
      permitHold: '12 months; permit age 15',
      adultNotes:
          'Adults 18-20 have separate pre-qualification rules (not verified)',
      writtenTest:
          'Required for permit; 25 questions, 20 correct (80%) [from third-party; official page blocked automated fetch]',
      documents:
          'ID/lawful presence, SSN, CO residency, DR 2460 Affidavit of Liability and Guardianship (signed by parent/guardian/responsible adult), driver ed certificate, signed drive-time log',
      source: 'https://dmv.colorado.gov/minor-permit',
    ),
    StateRequirement(
      name: 'Connecticut',
      abbr: 'CT',
      practiceHours: 40,
      nightHours: 0,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: true,
      practiceLabel: '40 (professional instruction counts)',
      nightLabel: 'Not specified',
      driverEd:
          'Driver ed or home training required under 18, incl. 8-hour Safe Driving Practices course; parents attend 2-hr class',
      permitHold: '180 days (120 with driver ed); permit age 16',
      adultNotes: '18+: adult learner permit held 90 days',
      writtenTest:
          'Required for permit; 25 questions, 20 correct (80%), plus vision test',
      documents:
          'Form R-229 application, ID docs, parent/guardian present or Form 2-D, Work Zone Safety course certificate (per DMV), \$40 fee; CS-1 course certificate sent electronically',
      source:
          'https://portal.ct.gov/dmv/licenses-permits-ids/teen-drivers-license',
    ),
    StateRequirement(
      name: 'Delaware',
      abbr: 'DE',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Required under 18: approved course (30 classroom, 7 behind-the-wheel, 7 observation hrs)',
      permitHold:
          'Level 1 permit: 6 months supervised (12 months total GDL); permit age 16',
      adultNotes: 'Driver ed requirement applies under 18',
      writtenTest:
          'Required; 30 questions, 24 correct (80%); can be given by driver ed teacher',
      documents:
          'ID/legal presence, SSN, residency proofs, driver ed qualification certificate, sponsor (parent) signature',
      source:
          'https://dmv.de.gov/DriverServices/faqs/index.shtml?dc=dr_faq_under18',
    ),
    StateRequirement(
      name: 'District of Columbia',
      abbr: 'DC',
      practiceHours: 40,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: false,
      practiceLabel:
          '40 in learner stage (+10 night hrs in intermediate stage)',
      nightLabel: '10 (intermediate stage)',
      driverEd: 'Not required',
      permitHold: '6 months; permit age 16',
      adultNotes: 'GDL applies to applicants under 21',
      writtenTest:
          'Required for permit; ages 16-20: 30 questions, 24 correct; 21+: 25 questions, 20 correct',
      documents:
          'Proof of identity/age, 2 DC residency docs, SSN, parental consent (16-17)',
      source: 'https://dmv.dc.gov/service/obtain-real-id-learner-permit',
    ),
    StateRequirement(
      name: 'Florida',
      abbr: 'FL',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 360,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50 (parent certification)',
      nightLabel: '10',
      driverEd:
          '4-hr Traffic Law & Substance Abuse Education (TLSAE) course for all first-time drivers',
      permitHold: '12 months or until 18; permit age 15',
      adultNotes: 'TLSAE applies to all first-time applicants',
      writtenTest:
          'Required for learner license; 50 questions, 40 correct (80%)',
      documents:
          'ID/legal presence, SSN, 2 residential address docs, parental consent form (under 18), online-test proctoring form if tested online',
      source:
          'https://www.flhsmv.gov/driver-licenses-id-cards/licensing-requirements-teens-graduated-driver-license-laws-driving-curfews/',
    ),
    StateRequirement(
      name: 'Georgia',
      abbr: 'GA',
      practiceHours: 40,
      nightHours: 6,
      holdDays: 360,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '40 (parent affidavit)',
      nightLabel: '6',
      driverEd:
          'Joshua\'s Law for 16-yr-olds: 30-hr course + 6 hrs behind-the-wheel (or Parent/Teen Driving Guide); ADAP alcohol/drug course for 16-17',
      permitHold: '12 months + 1 day; permit age 15',
      adultNotes: '17-yr-old driver ed rules: not verified',
      writtenTest:
          'Required for Class CP permit; 20 road-rules + 20 road-sign questions, 15 correct on each (75%)',
      documents:
          'Identity, lawful status, 2 GA residency docs, SSN, school enrollment proof (e.g., DDS-1 certificate), parent signature; later ADAP + driver ed certificates',
      source:
          'https://dds.georgia.gov/georgia-licenses-ids-and-permits/new-license-id-or-permit/how-do-i-learners-permit',
    ),
    StateRequirement(
      name: 'Hawaii',
      abbr: 'HI',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 186,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd: 'Required under 18: 30 classroom + 6 behind-the-wheel hrs',
      permitHold: '180 days; permit age 15y6m',
      adultNotes: 'Provisional system applies to ages 16-17',
      writtenTest: 'Required for permit; 30 questions, 24 correct (80%)',
      documents:
          'ID/legal presence, SSN, residency, parental consent; driver ed/behind-the-wheel certificates for provisional (administered by counties)',
      source:
          'https://www.vrl.hawaiicounty.gov/driver-s-licensing/new-license-instruction-permit',
    ),
    StateRequirement(
      name: 'Idaho',
      abbr: 'ID',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 174,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Required under 17: 30 classroom, 6 behind-the-wheel, 6 observation hrs',
      permitHold:
          '6 months (supervised instruction period); training permit at 14y6m',
      adultNotes:
          '17+ can get instruction permit without driver ed or supervised hours',
      writtenTest: 'Required; 40 questions, 34 correct (85%) per ITD handbook',
      documents:
          'ID/legal presence, SSN, residency, parent/guardian consent, driver ed completion',
      source: 'https://itd.idaho.gov/dmv/young-drivers/',
    ),
    StateRequirement(
      name: 'Illinois',
      abbr: 'IL',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 270,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Enrollment required for permit (ages 15-17); ages 18-20 without school driver ed: 6-hour adult course',
      permitHold: '9 months; permit age 15',
      adultNotes: '18-20 need adult driver ed course',
      writtenTest: 'Required for permit; 35 questions, 28 correct (80%)',
      documents:
          'One document each from Groups A-D (signature, DOB/identity, SSN, residency), parent/guardian consent, driver ed instructor signature on application',
      source:
          'https://www.ilsos.gov/departments/drivers/driver_education/instructpermit.html',
    ),
    StateRequirement(
      name: 'Indiana',
      abbr: 'IN',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Optional (permit at 15 if enrolled in driver ed; otherwise 16)',
      permitHold: '180 days; permit age 15',
      adultNotes: 'Under-21 GDL rules',
      writtenTest:
          'Required for permit; 50 questions: 16 signs (need 14) + 34 laws (need 28); 80% each section',
      documents:
          'Identity, lawful status, SSN, 2 IN residency docs, proof of driver ed enrollment if under 16',
      source:
          'https://www.in.gov/bmv/licenses-permits-ids/learners-permits-and-drivers-licenses-overview/learners-permit/',
    ),
    StateRequirement(
      name: 'Iowa',
      abbr: 'IA',
      practiceHours: 20,
      nightHours: 2,
      holdDays: 360,
      permitAgeMonths: 168,
      driverEdRequired: true,
      practiceLabel:
          '20 during permit (+10 more incl. 2 night during intermediate stage)',
      nightLabel: '2',
      driverEd: 'Required for intermediate license',
      permitHold: '12 months (cumulative); permit age 14',
      adultNotes: 'GDL applies under 18',
      writtenTest:
          'Required for permit; 35 questions, 28 correct (80%) [count from third-party]',
      documents:
          'Primary ID, proof of residency, SSN, parent/guardian written consent (Form 430018)',
      source:
          'https://iowadot.gov/drivers-licenses-ids/get-or-renew-drivers-licenses-ids-permits/under-18-permit-license-or-id/instruction-permit-under-age-18',
    ),
    StateRequirement(
      name: 'Kansas',
      abbr: 'KS',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 360,
      permitAgeMonths: 168,
      driverEdRequired: false,
      practiceLabel: '50 (25 by age 15, all 50 by 16; parent affidavit)',
      nightLabel: '10',
      driverEd:
          'Optional (required for restricted license at 15; DE-99 certificate can waive written test)',
      permitHold: '12 months; permit age 14',
      adultNotes: 'GDL applies to minors',
      writtenTest:
          'Required for permit; 25 questions, 80% (per KS handbook/statute)',
      documents:
          'ID/legal presence, SSN, residency, parent/guardian application/affidavit',
      source: 'https://www.ksrevenue.gov/dovgdl.html',
    ),
    StateRequirement(
      name: 'Kentucky',
      abbr: 'KY',
      practiceHours: 60,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '60',
      nightLabel: '10',
      driverEd: 'Not verified',
      permitHold: '180 days; permit age 15 (per IIHS)',
      adultNotes: 'Not verified',
      writtenTest:
          'Required for permit; 80% to pass (40 questions/32 correct per third-party)',
      documents:
          'Original/certified birth certificate, SS card, KY residency proof (2 for REAL ID), parent/guardian signature, School Compliance Verification form (TC 94-200) ages 15-17',
      source: 'https://drive.ky.gov/Drivers/Pages/GDLP.aspx',
    ),
    StateRequirement(
      name: 'Louisiana',
      abbr: 'LA',
      practiceHours: 50,
      nightHours: 15,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '15',
      driverEd:
          'Required ages 15-17: 38-hr course (30 classroom + 8 behind-the-wheel); 18+: 14-hr pre-licensing course',
      permitHold: '180 days; permit age 15',
      adultNotes: 'Adults must take 14-hr (or 38-hr) course',
      writtenTest: 'Required for permit; 40 questions, 32 correct (80%)',
      documents:
          'ID, proof of residency, SSN verification, additional ID; driver ed completion; parent signature (minors)',
      source:
          'https://expresslane.la.gov/omv/drivers/personal-driver-s-licenses/permits/',
    ),
    StateRequirement(
      name: 'Maine',
      abbr: 'ME',
      practiceHours: 70,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '70',
      nightLabel: '10',
      driverEd:
          'Required under 18 (commonly 30 classroom + 10 driving hrs; hours not verified on state site)',
      permitHold: '6 months; permit age 15',
      adultNotes: 'Permit hold and 70-hr log apply to under-21 applicants',
      writtenTest: 'Required for permit; 30 questions, 24 correct (80%)',
      documents:
          'ID/legal presence, SSN, residency, driver ed certificate (under 18), signed practice log (under 21)',
      source:
          'https://www.maine.gov/sos/bmv/driver-licenses-and-ids/car-license/license-age-restrictions',
    ),
    StateRequirement(
      name: 'Maryland',
      abbr: 'MD',
      practiceHours: 60,
      nightHours: 10,
      holdDays: 270,
      permitAgeMonths: 189,
      driverEdRequired: true,
      practiceLabel: '60 (under 25); 14 (25+)',
      nightLabel: '10',
      driverEd: 'Required at every age (Rookie Driver program)',
      permitHold:
          '9 months (under 18); 3 months (18/19-24); 45 days (25+); permit age 15y9m',
      adultNotes: 'Adults still need driver ed and log',
      writtenTest: 'Required for permit; 25 questions, 22 correct (88%)',
      documents:
          'Identity, SSN, MD residency docs, parent co-signature (under 18), completed Practice & Skills Log at road test',
      source:
          'https://mva.maryland.gov/your-mva-guide/teens-new-drivers/learners-permit',
    ),
    StateRequirement(
      name: 'Massachusetts',
      abbr: 'MA',
      practiceHours: 40,
      nightHours: 0,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: true,
      practiceLabel: '40 (30 with approved skills-development program)',
      nightLabel: 'Not specified',
      driverEd:
          'Required under 18: 30 classroom + 12 behind-the-wheel + 6 observation hrs; parent 2-hr class',
      permitHold: '6 months; permit age 16',
      adultNotes: 'Driver ed/JOL rules apply under 18',
      writtenTest: 'Required for permit; 25 questions, 18 correct',
      documents:
          'Application, ID/legal presence, SSN, residency, parent/guardian signature (under 18)',
      source:
          'https://www.mass.gov/info-details/junior-operator-license-jol-requirements',
    ),
    StateRequirement(
      name: 'Michigan',
      abbr: 'MI',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 177,
      driverEdRequired: true,
      practiceLabel: '50 (30 before Segment 2)',
      nightLabel: '10 (2 before Segment 2)',
      driverEd:
          'Required under 18: Segment 1 (24 classroom, 6 behind-the-wheel, 4 observation) before permit; Segment 2 before license',
      permitHold: '6 months (Level 1); permit age 14y9m',
      adultNotes: '18+ not required to take driver ed or GDL',
      writtenTest:
          'Segment 1 knowledge test, 70% to pass (question count not verified)',
      documents:
          'Segment 1/2 certificates, parent consent, ID/legal presence, SSN, residency, parent certification of 50 hrs',
      source: 'https://www.michigan.gov/sos/license-id/new-drivers-under-18',
    ),
    StateRequirement(
      name: 'Minnesota',
      abbr: 'MN',
      practiceHours: 50,
      nightHours: 15,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '50 (40 if parent takes supplemental class)',
      nightLabel: '15',
      driverEd: 'Required under 18: 30 classroom + 6 behind-the-wheel',
      permitHold: '6 months; permit age 15',
      adultNotes: 'Hold applies to 18+ unless driver ed (per IIHS)',
      writtenTest:
          'Required for permit; 80% (40 questions/32 correct per third-party)',
      documents:
          'ID/legal presence, SSN, residency, parent signature, driver ed classroom completion',
      source:
          'https://dps.mn.gov/divisions/ots/safe-driving-information-and-laws/driving-safety-tips/teen-driving/graduated-dl',
    ),
    StateRequirement(
      name: 'Mississippi',
      abbr: 'MS',
      practiceHours: 0,
      nightHours: 0,
      holdDays: 360,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: 'None',
      nightLabel: 'None',
      driverEd:
          'Not required per DPS permit page (IIHS lists driver ed for under 18; not verified)',
      permitHold:
          '12 months (applicants 17+ may get permit and license same day); permit age 15',
      adultNotes: '17+ exempt from 12-month hold',
      writtenTest:
          'Required for permit, in person; question count/passing score not verified (third-party cites 30 Q / 80%)',
      documents:
          'Application, original birth certificate, SS card or official SSA mail with full SSN, 2 residency proofs, school attendance form (ages 15-17, under 30 days old); Waiver of Road Testing Affidavit for license',
      source:
          'https://www.driverservicebureau.dps.ms.gov/Drivers/Learners_Permit',
    ),
    StateRequirement(
      name: 'Missouri',
      abbr: 'MO',
      practiceHours: 40,
      nightHours: 10,
      holdDays: 182,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '40',
      nightLabel: '10',
      driverEd: 'Not required',
      permitHold: '182 days; permit age 15',
      adultNotes: 'GDL applies under 18',
      writtenTest:
          'Required for permit (MSHP station); 25 questions, 20 correct (80%) + road-sign test',
      documents:
          'Identity, lawful status, SSN, MO residency; parent/guardian accompanies and signs; Driver Examination Record',
      source:
          'https://dor.mo.gov/driver-license/issuance/graduated-driver-license/details.html',
    ),
    StateRequirement(
      name: 'Montana',
      abbr: 'MT',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 174,
      driverEdRequired: true,
      practiceLabel: '50 (75 incl. 15 night if parent-taught online course)',
      nightLabel: '10',
      driverEd: 'Required under 16 (traffic education)',
      permitHold: '6 months; learner license at 14y6m with traffic ed',
      adultNotes: 'GDL applies under 18',
      writtenTest:
          'Required; 33 questions, 27 correct (82%) [count from third-party]',
      documents:
          'ID, residency, authorized presence, SSN, parent certification, driving log, traffic ed certificate',
      source: 'https://mvdmt.gov/new-driver-license/drivers-under-18/',
    ),
    StateRequirement(
      name: 'Nebraska',
      abbr: 'NE',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50 certified (or approved driver safety course instead)',
      nightLabel: '10',
      driverEd: 'Optional (substitutes for 50-hr certification)',
      permitHold: '6 months; LPD at 15',
      adultNotes: 'Provisional permit (POP) system for 16-17',
      writtenTest: 'Required; 25 questions, 80%',
      documents:
          'Citizenship/lawful status, 2 NE address docs, SSN, DMV 50-hour certification form signed by parent/licensed adult',
      source: 'https://dmv.nebraska.gov/dl/pop',
    ),
    StateRequirement(
      name: 'Nevada',
      abbr: 'NV',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 186,
      driverEdRequired: true,
      practiceLabel: '50 (DLD-130 log)',
      nightLabel: '10',
      driverEd: 'Required under 18 for license',
      permitHold: '6 months; permit age 15y6m',
      adultNotes: 'GDL applies under 18',
      writtenTest:
          'Required for permit; 25 questions, 20 correct (80%) (online or in person)',
      documents:
          'ID/legal presence, SSN, 2 residency, parent/guardian signature, DLD-130 log, driver ed certificate',
      source: 'https://dmv.nv.gov/driveeduteens.htm',
    ),
    StateRequirement(
      name: 'New Hampshire',
      abbr: 'NH',
      practiceHours: 40,
      nightHours: 10,
      holdDays: 0,
      permitAgeMonths: 186,
      driverEdRequired: true,
      practiceLabel: '40 (beyond driver ed)',
      nightLabel: '10',
      driverEd:
          'Required under 18: 30 classroom + 10 behind-the-wheel + 6 observation hrs',
      permitHold:
          'None - NH issues no learner\'s permit (supervised driving allowed from 15y6m)',
      adultNotes: 'Under-18 youth operator rules',
      writtenTest:
          'Taken at license application (no permit stage); 80% to pass (question count not verified)',
      documents:
          'ID/legal presence, SSN, residency, parent/guardian permission, driver ed certificate, supervised-hours log',
      source:
          'https://www.dmv.nh.gov/drivers-licensenon-driver-ids/driver-licensing-requirements-minors',
    ),
    StateRequirement(
      name: 'New Jersey',
      abbr: 'NJ',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: false,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Behind-the-wheel course required for 16-yr-old special learner permit; optional at 17+',
      permitHold: '6 months (under 21); 3 months (21+); permit age 16',
      adultNotes: 'GDL applies to adults too',
      writtenTest: 'Required; 50 questions, 40 correct (80%)',
      documents:
          '6 Points of ID, SSN, proof of address, parent/guardian consent (under 18)',
      source: 'https://www.nj.gov/mvc/license/firstlic.htm',
    ),
    StateRequirement(
      name: 'New Mexico',
      abbr: 'NM',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Required under 18 (includes 3-hr DWI component); 18-24: \'None for the Road\' DWI course',
      permitHold: '6 months; permit age 15',
      adultNotes: '18-24 DWI awareness course',
      writtenTest:
          'Required for permit; count/score not verified on official site (third-party: 25 Q / 72%)',
      documents:
          '1 identity/age doc, ID number (SSN) for REAL ID, 2 NM residency docs, parent/guardian signature, driver ed enrollment/referral; signed driving log',
      source:
          'https://www.mvd.newmexico.gov/nm-drivers-licenses-ids/drivers-license/apply-for-a-learners-permit/',
    ),
    StateRequirement(
      name: 'New York',
      abbr: 'NY',
      practiceHours: 50,
      nightHours: 15,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: false,
      practiceLabel: '50',
      nightLabel: '15 (after sunset)',
      driverEd:
          '5-hour pre-licensing course required for all (or approved driver ed)',
      permitHold: '6 months before road test (under 18); permit age 16',
      adultNotes: 'Pre-licensing course applies to all ages',
      writtenTest:
          'Required for permit; 20 questions, 14 correct incl. 2 of 4 road-sign questions',
      documents:
          '6 points of ID (MV-44 application), SSN, parent consent (under 18), MV-262 certification of 50 hrs, MV-278 course certificate at road test',
      source:
          'https://dmv.ny.gov/driver-license/complete-pre-licensing-requirements',
    ),
    StateRequirement(
      name: 'North Carolina',
      abbr: 'NC',
      practiceHours: 60,
      nightHours: 10,
      holdDays: 270,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '60',
      nightLabel: '10 (per IIHS)',
      driverEd: 'Required ages 15-17: 30 classroom + 6 behind-the-wheel',
      permitHold: '9 months; permit age 15',
      adultNotes: 'Driving Eligibility Certificate eliminated Oct 1, 2026',
      writtenTest:
          'Required: written, sign and vision tests; 80% to pass (count not verified)',
      documents:
          'ID/DOB doc, SSN proof, 1 NC residency doc, driver ed certificate, parent present; at road test: 60-hr log, insurance, registration',
      source:
          'https://www.ncdot.gov/dmv/license-id/driver-licenses/new-drivers/Pages/level1.aspx',
    ),
    StateRequirement(
      name: 'North Dakota',
      abbr: 'ND',
      practiceHours: 50,
      nightHours: 0,
      holdDays: 360,
      permitAgeMonths: 168,
      driverEdRequired: true,
      practiceLabel: '50 if under 16; none if 16+',
      nightLabel: 'Not specified',
      driverEd: 'Required under 16: 30 classroom + 6 behind-the-wheel',
      permitHold:
          '12 months (under 16); 6 months or until 18 (age 16-17); permit age 14',
      adultNotes: '16+ have reduced requirements',
      writtenTest:
          'Required; 25 questions, 20 correct (80%) (online or office)',
      documents: 'ID/DOB, ND address proof, SSN, parent/guardian approval',
      source: 'https://www.dot.nd.gov/driver/how-apply-learners-permit',
    ),
    StateRequirement(
      name: 'Ohio',
      abbr: 'OH',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 186,
      driverEdRequired: true,
      practiceLabel: '50 (notarized BMV 5791 affidavit + log)',
      nightLabel: '10',
      driverEd:
          'Required under 21: 24 classroom/online + 8 behind-the-wheel hrs',
      permitHold: '6 months; permit age 15y6m',
      adultNotes: 'Driver ed applies through age 20',
      writtenTest: 'Required for permit; 40 questions, 75% (30 correct)',
      documents:
          'ID/legal presence, SSN, 2 residency proofs, parent signature, driver training certificate, BMV 5791 affidavit',
      source: 'https://bmv.ohio.gov/dl-gdl.aspx',
    ),
    StateRequirement(
      name: 'Oklahoma',
      abbr: 'OK',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd: 'Optional (completion can waive written test)',
      permitHold: '180 days; permit age 15',
      adultNotes: 'GDL applies under 18',
      writtenTest: 'Required; 20 questions, 15 correct (75%)',
      documents:
          'ID, lawful presence, residency, SSN, parent/guardian or notarized authorization, driver ed docs if applicable',
      source: 'https://www.oklahoma.gov/service/all-pages/learner-permit.html',
    ),
    StateRequirement(
      name: 'Oregon',
      abbr: 'OR',
      practiceHours: 50,
      nightHours: 0,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50 with ODOT-approved driver ed, or 100 without',
      nightLabel: 'Not specified',
      driverEd: 'Optional (halves the hour requirement)',
      permitHold: '6 months; permit age 15',
      adultNotes: 'Provisional rules for 16-17',
      writtenTest: 'Required for permit; 35 questions, 28 correct (80%)',
      documents:
          'ID/DOB, address proof, SSN (or certify none), parent/guardian signature',
      source: 'https://www.oregon.gov/odot/dmv/teen/pages/license.aspx',
    ),
    StateRequirement(
      name: 'Pennsylvania',
      abbr: 'PA',
      practiceHours: 65,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: false,
      practiceLabel: '65',
      nightLabel: '10 (+5 in bad weather)',
      driverEd: 'Optional',
      permitHold: '6 months; permit age 16',
      adultNotes: '65-hr rule applies under 18',
      writtenTest: 'Required for permit; 18 questions, 15 correct',
      documents:
          'DL-180 application with health-care provider physical, birth certificate/passport, SS card, 2 residency proofs, parent consent; DL-180C (65-hr certification) at road test',
      source: 'https://www.pa.gov/services/dmv/get-a-learners-permit',
    ),
    StateRequirement(
      name: 'Rhode Island',
      abbr: 'RI',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 192,
      driverEdRequired: true,
      practiceLabel: '50 (parent affidavit)',
      nightLabel: '10',
      driverEd:
          'Required under 18: 33-hr classroom course (CCRI); parent course',
      permitHold: '6 months; permit age 16',
      adultNotes: '18+: adult permit held 30 days',
      writtenTest:
          'Required; 40 multiple-choice questions (passing score not verified)',
      documents:
          'ID/legal presence, SSN, residency, driver ed completion, parent signature',
      source:
          'https://dmv.ri.gov/licenses-permits-ids/permits-tests/new-license-permits',
    ),
    StateRequirement(
      name: 'South Carolina',
      abbr: 'SC',
      practiceHours: 40,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '40',
      nightLabel: '10',
      driverEd:
          'Required for first license at 15-16: 8 classroom + 6 driving hrs',
      permitHold: '180 days; permit age 15',
      adultNotes: '18+: hold permit 30 days',
      writtenTest: 'Required for permit; 30 questions, 24 correct (80%)',
      documents:
          'SSN, original identity/citizenship docs, SC address proof (2 for REAL ID), parent signature',
      source:
          'https://www.dmv.sc.gov/driver-services/drivers-license/beginner-permits',
    ),
    StateRequirement(
      name: 'South Dakota',
      abbr: 'SD',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 275,
      permitAgeMonths: 168,
      driverEdRequired: false,
      practiceLabel: '50',
      nightLabel: '10 (+10 inclement weather)',
      driverEd: 'Optional (shortens hold; can waive knowledge test)',
      permitHold: '275 days (180 with driver ed); permit age 14',
      adultNotes: 'GDL applies to minors',
      writtenTest:
          'Required (unless driver ed certificate); 25 questions, 20 correct (80%) [count from third-party]',
      documents:
          'Certified birth certificate, original SS card, 2 address docs, parent/guardian consent',
      source:
          'https://www.sd.gov/dps?id=cs_kb_article_view&sysparm_article=KB0043735',
    ),
    StateRequirement(
      name: 'Tennessee',
      abbr: 'TN',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50 (SF-1256 certification)',
      nightLabel: '10',
      driverEd: 'Not required',
      permitHold: '180 days; permit age 15',
      adultNotes: 'GDL applies under 18',
      writtenTest:
          'Required for permit; 30 questions, 24 correct (80%) (online option for 15-17)',
      documents:
          'Citizenship/lawful presence, SSN, 2 TN residency proofs, SF-1010 school attendance (within 30 days), parent/guardian affidavit',
      source: 'https://www.tn.gov/safety/driver-services/classd/teengdl.html',
    ),
    StateRequirement(
      name: 'Texas',
      abbr: 'TX',
      practiceHours: 30,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '30',
      nightLabel: '10',
      driverEd:
          'Required under 18: classroom (24 hrs block or 6 hrs concurrent before permit) + 14 hrs in-car instruction/observation; ITTD video within 90 days of road test',
      permitHold: '6 months; permit age 15',
      adultNotes: 'Adults 18-24: 6-hr adult driver ed (not verified)',
      writtenTest:
          'Required (often during driver ed); 70% to pass (30 questions per third-party; not verified)',
      documents:
          'Application, citizenship/lawful presence, TX residency, identity, SSN, DE-964 driver ed certificate, VOE school form or diploma/GED, parent present',
      source:
          'https://www.dps.texas.gov/section/driver-license/texas-learners-license-teen',
    ),
    StateRequirement(
      name: 'Utah',
      abbr: 'UT',
      practiceHours: 40,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '40',
      nightLabel: '10',
      driverEd: 'Required under 19',
      permitHold: '6 months (16-17); permit age 15',
      adultNotes: 'Driver ed applies under 19',
      writtenTest: 'Required for permit; 50 questions, 40 correct (80%)',
      documents:
          'Identity, lawful presence, SSN, 2 Utah address docs, parent/guardian financial-responsibility signature',
      source: 'https://dld.utah.gov/learner-permit/',
    ),
    StateRequirement(
      name: 'Vermont',
      abbr: 'VT',
      practiceHours: 40,
      nightHours: 10,
      holdDays: 360,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '40',
      nightLabel: '10',
      driverEd:
          'Required under 18: 30 classroom + 6 behind-the-wheel + 6 observation',
      permitHold: '12 months; permit age 15',
      adultNotes: 'Junior license rules under 18',
      writtenTest:
          'Required for permit (online); 20 questions, 16 correct (80%)',
      documents:
          'ID/legal presence, SSN, residency, parent consent, driver ed certificate, practice log',
      source: 'https://dmv.vermont.gov/licenses/new/learners-permit',
    ),
    StateRequirement(
      name: 'Virginia',
      abbr: 'VA',
      practiceHours: 45,
      nightHours: 15,
      holdDays: 270,
      permitAgeMonths: 186,
      driverEdRequired: true,
      practiceLabel: '45 (parent certifies on completion certificate)',
      nightLabel: '15 (after sunset)',
      driverEd:
          'Required under 18 (classroom + in-car); from Jan 1, 2027 also required for ages 18-20',
      permitHold:
          '9 months (under 18); from Jan 1, 2027: 90 days (18-20), 60 days or driver ed (21+); permit age 15y6m',
      adultNotes: 'New adult rules start 2027',
      writtenTest:
          'Required for permit; part 1: 10 sign questions (all must be correct); part 2: 30 questions, 24 correct (80%)',
      documents:
          'ID/legal presence, SSN, 2 VA residency proofs, parent consent; driver ed certificate sent by school',
      source:
          'https://www.dmv.virginia.gov/licenses-ids/learners/revised-learners-permit-holding-period-and-driver-education-requirements-faqs',
    ),
    StateRequirement(
      name: 'Washington',
      abbr: 'WA',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Required under 18 (state is phasing in requirement up to age 24 - dates not verified)',
      permitHold: '6 months; permit age 15 (with driver ed)',
      adultNotes: 'Expanding to young adults',
      writtenTest: 'Required for permit; 40 questions, 32 correct (80%)',
      documents:
          'Identity, SSN (or declaration), WA residency, parental authorization, proof of relationship if names differ',
      source:
          'https://dol.wa.gov/driver-licenses-and-permits/get-your-first-license-or-permit/driver-license-application-ages-16-17',
    ),
    StateRequirement(
      name: 'West Virginia',
      abbr: 'WV',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50 (none if driver ed completed)',
      nightLabel: '10',
      driverEd: 'Optional; DUI awareness required',
      permitHold: '6 months; permit age 15',
      adultNotes: 'GDL applies under 18',
      writtenTest: 'Required for permit; 25 questions, 19 correct (76%)',
      documents:
          'Certified birth certificate, SS card, parental consent, School Driver Eligibility Certificate, DUI awareness completion',
      source: 'https://dmv.wv.gov/graduated-drivers-licensing-gdl',
    ),
    StateRequirement(
      name: 'Wisconsin',
      abbr: 'WI',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 180,
      permitAgeMonths: 180,
      driverEdRequired: true,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd:
          'Required under 18 (enrolled for permit): 30 classroom + 6 behind-the-wheel + 6 observation',
      permitHold: '6 months; permit age 15',
      adultNotes: 'GDL applies under 18',
      writtenTest:
          'Required for permit; knowledge test 50 Q / 40 correct + signs test 15 Q / 12 correct (80%)',
      documents:
          'ID/legal presence, SSN, residency, adult sponsor signature, driver ed enrollment proof',
      source:
          'https://wisconsindot.gov/Pages/dmv/teen-driver/yr-frst-lcns/permit.aspx',
    ),
    StateRequirement(
      name: 'Wyoming',
      abbr: 'WY',
      practiceHours: 50,
      nightHours: 10,
      holdDays: 10,
      permitAgeMonths: 180,
      driverEdRequired: false,
      practiceLabel: '50',
      nightLabel: '10',
      driverEd: 'Optional (required for unrestricted license under 17)',
      permitHold: '10 days; permit age 15',
      adultNotes: 'GDL applies under 18',
      writtenTest:
          'Required for permit; 80% to pass (question count not verified)',
      documents:
          'ID/legal presence, SSN, residency, parent/guardian certification of hours and signature',
      source:
          'https://www.dot.state.wy.us/home/driver_license_records/driver-license/learner-permits.html',
    ),
  ];
}
