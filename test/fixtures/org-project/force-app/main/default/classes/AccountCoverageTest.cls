@IsTest
private class AccountCoverageTest {
    @IsTest
    static void partialCoverage() {
        Account acc = new Account(Name = 'Test');
        insert acc;
        new AccountHandler().beforeInsert(new List<Account>{ new Account(Name = 'X') });
        System.assertEquals('Standard Profile', new AccountProfile().getProfileName('Standard'));
    }
}
